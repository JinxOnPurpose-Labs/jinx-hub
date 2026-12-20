/* MessageKit Mana — optional enhancements; no Web Components, imports, or network calls.
   Load /mana.css independently, optional /mana-font.css, then /mana.js with defer.
   Put complete initial HTML inside .mkdc; CSS presentation does not require this script.
   Native controls/disclosures/forms/media remain usable without scripting.
   Discord build 681377. Default theme: reference Dark (theme-darker).
   <embed-card> is intentional: native <embed> is a void/plugin element.
   <file> (also file-attachment) gets a real attachment icon from data-filename or
   its link text. Optional data-size (bytes), data-mime and data-type overrides.

   Interaction contract:
   source.addEventListener("mana:action", event => {
     // detail.kind: button | reaction | poll | select | submit | dismiss
     // detail.action: source's data-action, or kind
     // detail: value/values, emoji/selected/count, formData/submitter, or message
     // event.preventDefault() cancels the local update.
     // Call detail.waitUntil(promise) synchronously to await your backend.
   })
   Rejected promises show errors without committing local counts/selection.
   mana:complete and mana:error bubble from the same source.
   No handler: controls update local demo state only; nothing is persisted.
   Native select/form submission remains native unless a form has data-action/data-poll.
   Native click/change listeners continue to work. Rich selects also emit change.
   Multi-select: listbox aria-multiselectable="true"; data-name integrates with FormData.
   Initial rich selection: aria-selected="true"; data-default controls form reset.
   Search: input[type=search] inside select-panel. data-min/data-max constrain selection.
   Polls: poll > form[data-poll] > fieldset > poll-option, native inputs, data-votes on each option,
   data-total on poll = number of voters. data-closed/data-expires end voting.
   data-action buttons/forms opt into async state; data-success-label is optional.
   time[datetime][data-format]: relative/time/date/short/long/full or Discord t/T/d/D/f/F/R.
   time[data-edited] shows (edited), with the full timestamp on hover.
   Empty app-badge displays APP; native HTML requires an explicit closing tag.
   Native spoiler disclosures and checkbox labels work without this script.
   Bare spoiler wrappers get generated reveal controls when enhanced.
   Collapsibles: collapsible > details[data-collapsible-item]; native disclosures,
   set open for initial expansion. Up/Down and Home/End move focus between headings.
   Toggling stays local and never emits mana:action.
   data-ephemeral generates a default notice unless supplied; its eye icon is automatic.
   a[data-button] is a native Link button with a launch icon and no hover underline.
   Media: a[data-media] inside media-gallery opens a native dialog, with zoom/navigation.
   Modals: data-modal-open="dialog-id", data-modal-close; form[data-close-on-submit].
   Scope app event listeners to your wrapper; handle backend authorization yourself.
   Mana.refresh(root), Mana.setState(element, state, message), Mana.openModal(idOrDialog).
   Fonts are host-owned (--mkdc-font/--mkdc-code-font); optional mana-font.css embeds Mana Sans/Mana Mono.
   Full runnable examples and interaction contract: /mana-css-demo.html.
*/
;(() => {
	if (window.Mana) return

	const fileTypes = {
		acrobat: ["pdf"],
		ae: ["aep", "aepx"],
		ai: ["ai"],
		archive: ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"],
		audio: ["mp3", "ogg", "opus", "wav", "aiff", "flac", "m4a"],
		code: [
			"js",
			"jsx",
			"ts",
			"tsx",
			"json",
			"c",
			"cpp",
			"h",
			"hpp",
			"cs",
			"py",
			"rs",
			"go",
			"rb",
			"java",
			"php",
			"sh",
			"yaml",
			"yml",
			"toml",
			"sql",
			"swift",
			"kt",
			"lua",
		],
		document: ["txt", "rtf", "doc", "docx", "md", "pages", "ppt", "pptx", "log"],
		image: ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "heic"],
		ps: ["psd", "psb"],
		sketch: ["sketch"],
		spreadsheet: ["csv", "xls", "xlsx", "numbers", "ods"],
		video: ["mp4", "webm", "mov", "mkv", "avi", "m4v"],
		webcode: ["html", "htm", "xml", "svg", "css", "scss", "less", "xhtml"],
	}
	for (const type of ["focus", "blur"])
		window.addEventListener(type, () => {
			for (const dots of document.querySelectorAll(".mkdc loading-dots[data-mana-loading]"))
				dots.toggleAttribute("data-unfocused", !document.hasFocus())
		})
	// Native DOM only. These helpers are shared by multiple interaction systems.
	const modalLayouts = new ResizeObserver((entries) =>
		requestAnimationFrame(() => {
			for (const { target } of entries) {
				if (!target.isConnected) {
					modalLayouts.unobserve(target)
					continue
				}
				const dialog = target.closest("dialog")
				if (!dialog?.open) continue
				const body = dialog.querySelector("modal-body")
				if (!body) continue
				const scrollable = body.scrollHeight > body.clientHeight + 1
				if (dialog.hasAttribute("data-scrollable") !== scrollable)
					dialog.toggleAttribute("data-scrollable", scrollable)
			}
		}),
	)
	const states = new WeakMap()
	const viewers = new WeakMap()
	const mediaSessions = new WeakMap()
	const pollSelections = new WeakMap()
	const selectSearch = new WeakMap()
	const within = (root, selector) => [
		...(root instanceof Element && root.matches(selector) ? [root] : []),
		...root.querySelectorAll(selector),
	]

	const setState = (element, state = "idle", message = "") => {
		if (!(element instanceof HTMLElement) || !element.closest(".mkdc")) return
		if (!["idle", "loading", "success", "error"].includes(state)) return
		let saved = states.get(element)
		if (!saved) {
			saved = { disabled: new Map(), status: null, busy: null, loading: false }
			states.set(element, saved)
		}
		if (state === "loading" && !saved.loading) {
			saved.loading = true
			saved.busy = element.getAttribute("aria-busy")
			for (const control of within(element, "button, input, select, textarea, fieldset")) {
				saved.disabled.set(control, control.disabled)
				control.disabled = true
				if (
					control instanceof HTMLButtonElement &&
					(control === element || control.type === "submit")
				) {
					const dots = document.createElement("loading-dots")
					dots.setAttribute("data-mana-loading", "")
					dots.setAttribute("aria-hidden", "true")
					dots.toggleAttribute("data-unfocused", !document.hasFocus())
					dots.innerHTML =
						'<svg width="24.5" height="7" viewBox="0 0 24.5 7" fill="currentColor"><circle cx="3.5" cy="3.5" r="3.5"/><circle cx="12.25" cy="3.5" r="3.5"/><circle cx="21" cy="3.5" r="3.5"/></svg>'
					control.append(dots)
				}
			}
		}
		if (state !== "loading" && saved.loading) {
			for (const [control, disabled] of saved.disabled) {
				control.disabled = disabled
				control.querySelector(":scope > loading-dots[data-mana-loading]")?.remove()
			}
			saved.disabled.clear()
			if (saved.busy === null) element.removeAttribute("aria-busy")
			else element.setAttribute("aria-busy", saved.busy)
			saved.loading = false
		} else if (state === "loading") element.setAttribute("aria-busy", "true")
		element.dataset.state = state
		if (message && !saved.status?.isConnected) {
			saved.status = document.createElement("interaction-status")
			saved.status.id = `mana-status-${crypto.randomUUID()}`
			saved.status.setAttribute("role", "status")
			;(element.closest("action-row") || element).insertAdjacentElement(
				"afterend",
				saved.status,
			)
			element.setAttribute(
				"aria-describedby",
				[element.getAttribute("aria-describedby"), saved.status.id]
					.filter(Boolean)
					.join(" "),
			)
		}
		if (saved.status) {
			saved.status.dataset.state = state
			saved.status.textContent = message
			saved.status.hidden = !message
		}
	}

	const runAction = async (source, kind, payload, commit = () => {}) => {
		if (source.closest('[aria-busy="true"]')) return false
		const pending = []
		let accepting = true
		const detail = {
			kind,
			action: source.dataset.action || kind,
			...payload,
			waitUntil(promise) {
				if (!accepting) throw new Error("Call waitUntil during the mana:action event.")
				pending.push(Promise.resolve(promise))
			},
		}
		const accepted = source.dispatchEvent(
			new CustomEvent("mana:action", { bubbles: true, cancelable: true, detail }),
		)
		accepting = false
		if (!accepted) {
			await Promise.allSettled(pending)
			return false
		}
		try {
			if (pending.length) setState(source, "loading", source.dataset.loadingLabel ?? "")
			const results = pending.length ? await Promise.all(pending) : []
			setState(source, "success", source.dataset.successLabel || "")
			commit()
			source.dispatchEvent(
				new CustomEvent("mana:complete", { bubbles: true, detail: { ...detail, results } }),
			)
			return true
		} catch (error) {
			setState(
				source,
				"error",
				error instanceof Error ? error.message : "Action failed. Try again.",
			)
			source.dispatchEvent(
				new CustomEvent("mana:error", { bubbles: true, detail: { ...detail, error } }),
			)
			return false
		}
	}

	const positionMenus = () => {
		for (const menu of document.querySelectorAll(".mkdc details[data-menu][open] > menu")) {
			menu.style.setProperty("--mkdc-menu-offset", "0px")
			menu.removeAttribute("data-placement")
			const rect = menu.getBoundingClientRect()
			menu.style.setProperty(
				"--mkdc-menu-offset",
				`${rect.left < 16 ? 16 - rect.left : Math.min(0, document.documentElement.clientWidth - 16 - rect.right)}px`,
			)
			if (rect.top < 8) menu.setAttribute("data-placement", "below")
		}
	}

	const renderSelect = (details) => {
		const list = details.querySelector('[role="listbox"], [data-options]')
		if (!list) return
		list.setAttribute("role", "listbox")
		if (list.hasAttribute("data-multiple")) list.setAttribute("aria-multiselectable", "true")
		for (const option of list.querySelectorAll("[data-value]")) {
			option.setAttribute("role", "option")
			const input = option.querySelector('input[type="checkbox"], input[type="radio"]')
			if (input && !details.hasAttribute("data-mana-select"))
				option.setAttribute("aria-selected", String(input.checked))
		}
		const multiple = list.getAttribute("aria-multiselectable") === "true"
		const options = [...list.querySelectorAll('[role="option"][data-value]')].filter(
			(option) => option.closest('[role="listbox"]') === list,
		)
		const selected = options.filter((option) => option.getAttribute("aria-selected") === "true")
		const summary = details.querySelector(":scope > summary")
		const label = summary?.querySelector("span")
		const search = details.querySelector('input[type="search"]')
		if (summary && search && search.parentElement !== summary)
			summary.insertBefore(search, summary.querySelector("select-chevron"))
		if (label) {
			if (!summary.hasAttribute("data-placeholder"))
				summary.dataset.placeholder = label.textContent
			const text = selected.length
				? multiple
					? `${selected.length} selected`
					: selected[0].dataset.label ||
						selected[0].querySelector("option-text > span")?.textContent ||
						selected[0].textContent.trim()
				: summary.dataset.placeholder
			if (label.textContent !== text) label.textContent = text
		}
		summary?.toggleAttribute("data-selected", selected.length > 0)
		details.dataset.value = selected[0]?.dataset.value ?? ""
		details.dataset.values = JSON.stringify(selected.map((option) => option.dataset.value))
		for (const option of options) {
			const input = option.querySelector('input[type="checkbox"], input[type="radio"]')
			if (input) input.checked = option.getAttribute("aria-selected") === "true"
			if (!option.hasAttribute("tabindex")) option.tabIndex = -1
			if (!option.hasAttribute("aria-selected")) option.setAttribute("aria-selected", "false")
		}
		let tags = summary?.querySelector("select-tags")
		if (multiple && summary) {
			if (!tags) {
				tags = document.createElement("select-tags")
				summary.insertBefore(tags, search || summary.querySelector("select-chevron"))
			}
			const signature = JSON.stringify(
				selected.map((option) => [
					option.dataset.value,
					option.dataset.label ||
						option.querySelector("option-text > span")?.textContent ||
						option.textContent.trim(),
				]),
			)
			if (tags.dataset.values !== signature) {
				tags.dataset.values = signature
				tags.replaceChildren()
				for (const option of selected) {
					const button = document.createElement("button")
					button.type = "button"
					button.dataset.selectRemove = option.dataset.value
					button.textContent =
						option.dataset.label ||
						option.querySelector("option-text > span")?.textContent ||
						option.textContent.trim()
					button.setAttribute("aria-label", `Remove ${button.textContent}`)
					tags.append(button)
				}
			}
			tags.hidden = !selected.length
		}
		details.setAttribute("data-mana-select", "")
		if (details.dataset.name && !list.querySelector("input[name]")) {
			const values = selected.map((option) => option.dataset.value)
			const inputs = [...details.querySelectorAll(":scope > input[data-mana-value]")]
			if (
				JSON.stringify(inputs.map((input) => [input.name, input.value])) !==
				JSON.stringify(values.map((value) => [details.dataset.name, value]))
			) {
				for (const input of inputs) input.remove()
				for (const value of values) {
					const input = document.createElement("input")
					input.type = "hidden"
					input.name = details.dataset.name
					input.value = value
					input.setAttribute("data-mana-value", "")
					details.append(input)
				}
			}
		}
	}

	const selectOption = (details, option) => {
		if (
			!option ||
			option.matches(':disabled, [aria-disabled="true"]') ||
			details.closest('[aria-busy="true"]')
		)
			return
		const list = option.closest('[role="listbox"]')
		const multiple = list?.getAttribute("aria-multiselectable") === "true"
		const options = [...list.querySelectorAll('[role="option"][data-value]')].filter(
			(item) => item.closest('[role="listbox"]') === list,
		)
		const selected = options.filter((item) => item.getAttribute("aria-selected") === "true")
		if (!multiple && selected.length === 1 && selected[0] === option) {
			details.open = false
			details.querySelector(":scope > summary")?.focus({ preventScroll: true })
			return
		}
		const next = multiple
			? selected.includes(option)
				? selected.filter((item) => item !== option)
				: [...selected, option]
			: [option]
		const maximum = Number(details.dataset.max) || Infinity
		const minimum = Number(details.dataset.min) || 0
		if (next.length > maximum || next.length < minimum) {
			setState(
				details,
				"error",
				`Choose between ${minimum} and ${maximum === Infinity ? "any number of" : maximum} options.`,
			)
			return
		}
		if (details.contains(document.activeElement)) option.focus({ preventScroll: true })
		runAction(
			details,
			"select",
			{ values: next.map((item) => item.dataset.value), value: next[0]?.dataset.value ?? "" },
			() => {
				for (const item of options)
					item.setAttribute("aria-selected", String(next.includes(item)))
				renderSelect(details)
				if (!multiple) {
					const focused = details.contains(document.activeElement)
					details.open = false
					if (focused)
						details.querySelector(":scope > summary")?.focus({ preventScroll: true })
				}
				details.dispatchEvent(new Event("change", { bubbles: true }))
			},
		)
	}

	const renderPoll = (poll) => {
		const form = poll.querySelector("form[data-poll]")
		if (form && !form.querySelector(":scope > fieldset")) {
			const fieldset = document.createElement("fieldset")
			fieldset.setAttribute(
				"aria-label",
				poll.querySelector("h3")?.textContent || "Poll answers",
			)
			for (const option of form.querySelectorAll(":scope > poll-option"))
				fieldset.append(option)
			form.prepend(fieldset)
			const footer = document.createElement("footer")
			const meta = document.createElement("small")
			meta.setAttribute("data-poll-meta", "")
			footer.append(meta)
			for (const button of form.querySelectorAll(':scope > button[type="submit"]'))
				footer.append(button)
			form.append(footer)
		}
		const options = [...poll.querySelectorAll("poll-option")]
		const expired =
			poll.dataset.expires && new Date(poll.dataset.expires).getTime() <= Date.now()
		if (expired) poll.setAttribute("data-closed", "")
		const closed = poll.hasAttribute("data-closed")
		const showResults =
			closed || poll.hasAttribute("data-results") || poll.hasAttribute("data-voted")
		const total = Math.max(
			0,
			Number(poll.dataset.total) ||
				options.reduce((sum, option) => sum + (Number(option.dataset.votes) || 0), 0),
		)
		for (const option of options) {
			const votes = Math.max(0, Number(option.dataset.votes) || 0)
			let count = option.querySelector("poll-count")
			if (!count) {
				count = document.createElement("poll-count")
				option.append(count)
			}
			const text = `${votes} · ${total ? Math.round((votes / total) * 100) : 0}%`
			if (count.textContent !== text) count.textContent = text
			count.hidden = !showResults
			option.style.setProperty(
				"--mana-vote-percent",
				`${showResults && total ? Math.min(100, (votes / total) * 100) : 0}%`,
			)
			let meter = option.querySelector("meter")
			if (!meter) {
				meter = document.createElement("meter")
				option.append(meter)
			}
			meter.min = 0
			meter.max = Math.max(1, total)
			meter.value = votes
			meter.setAttribute(
				"aria-label",
				`${option.querySelector("label")?.textContent.trim() || "Answer"}: ${text}`,
			)
			meter.hidden = !showResults
		}
		const meta = form?.querySelector("[data-poll-meta]")
		if (meta) {
			const text = `${total} ${total === 1 ? "vote" : "votes"}${closed ? " · Poll closed" : ""}`
			if (meta.textContent !== text) meta.textContent = text
		}
		if (closed)
			for (const control of poll.querySelectorAll("input, button")) control.disabled = true
		if (!pollSelections.has(poll))
			pollSelections.set(
				poll,
				poll.hasAttribute("data-voted")
					? [...poll.querySelectorAll("input:checked")].map((input) => input.value)
					: [],
			)
	}

	const renderTimes = (root = document) => {
		for (const time of within(root, ".mkdc time[datetime]")) {
			const date = new Date(time.dateTime)
			if (Number.isNaN(date.getTime())) continue
			const locale = time.closest("[lang]")?.getAttribute("lang") || undefined
			const format = time.dataset.format
			let text
			try {
				const full = new Intl.DateTimeFormat(locale, {
					dateStyle: "full",
					timeStyle: "short",
				}).format(date)
				if (time.dataset.tooltip !== full) time.dataset.tooltip = full
				time.removeAttribute("title")
				time.setAttribute("aria-label", full)
				if (!time.hasAttribute("tabindex")) time.tabIndex = 0
				if (!format && !time.hasAttribute("data-edited")) continue
				if (["relative", "R"].includes(format)) {
					const seconds = (date.getTime() - Date.now()) / 1000
					const units = [
						["year", 31536000],
						["month", 2592000],
						["day", 86400],
						["hour", 3600],
						["minute", 60],
						["second", 1],
					]
					const [unit, size] =
						units.find(([, size]) => Math.abs(seconds) >= size) ?? units[5]
					text = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
						Math.round(seconds / size),
						unit,
					)
				} else {
					const formats = {
						t: { timeStyle: "short" },
						T: { timeStyle: "medium" },
						d: { dateStyle: "short" },
						D: { dateStyle: "long" },
						f: { dateStyle: "long", timeStyle: "short" },
						F: { dateStyle: "full", timeStyle: "short" },
						time: { timeStyle: "short" },
						date: { dateStyle: "long" },
						short: { dateStyle: "short", timeStyle: "short" },
						long: { dateStyle: "long", timeStyle: "short" },
						full: { dateStyle: "full", timeStyle: "short" },
					}
					text = new Intl.DateTimeFormat(locale, formats[format] ?? formats.short).format(
						date,
					)
				}
				if (time.hasAttribute("data-edited")) text = "(edited)"
				if (time.textContent !== text) time.textContent = text
			} catch {
				/* Invalid host locale: leave the author's fallback text intact. */
			}
		}
	}

	const renderPlayer = (media) => {
		const player = media.closest("media-player")
		if (!player) return
		player.toggleAttribute("data-playing", !media.paused)
		const overlay = player.querySelector("[data-overlay]")
		if (overlay) overlay.hidden = !media.paused
		const play = player.querySelector('player-controls [data-player="play"]')
		play.setAttribute("aria-label", media.paused ? "Play" : "Pause")
		play.querySelector("discord-icon").dataset.icon = media.paused ? "play" : "pause"
		const mute = player.querySelector('[data-player="mute"]')
		mute.setAttribute("aria-label", media.muted ? "Unmute" : "Mute")
		mute.querySelector("discord-icon").dataset.icon =
			media.muted || !media.volume ? "muted" : "volume"
		const seek = player.querySelector('[data-player="seek"]')
		const progress =
			Number.isFinite(media.duration) && media.duration > 0
				? media.currentTime / media.duration
				: 0
		seek.value = String(Math.round(progress * 1000))
		seek.style.setProperty("--mana-progress", `${progress * 100}%`)
		const volume = player.querySelector('[data-player="volume"]')
		volume.value = String(media.muted ? 0 : media.volume * 100)
		volume.style.setProperty("--mana-progress", `${volume.value}%`)
		const text = [media.currentTime, media.duration]
			.map((seconds) => {
				const value = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
				return `${value >= 3600 ? `${Math.floor(value / 3600)}:` : ""}${value >= 3600 ? String(Math.floor(value / 60) % 60).padStart(2, "0") : Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`
			})
			.join(" / ")
		const time = player.querySelector("player-time")
		if (time.textContent !== text) time.textContent = text
	}

	const refresh = (root = document) => {
		for (const wrapper of within(root, ".mkdc")) wrapper.setAttribute("data-mana-enhanced", "")
		for (const control of within(root, ".mkdc [data-requires-js]")) {
			control.disabled = false
			control.removeAttribute("data-requires-js")
		}
		for (const badge of within(root, ".mkdc app-badge")) {
			if (badge.childNodes.length && !badge.children.length && !badge.textContent.trim())
				badge.replaceChildren()
		}
		for (const chat of within(
			root,
			".mkdc chat[data-ephemeral], .mkdc chat:has(> ephemeral-notice[data-mana-generated])",
		)) {
			const notices = [...chat.querySelectorAll("ephemeral-notice")].filter(
				(notice) => notice.closest("chat") === chat,
			)
			const generated = notices.find((notice) => notice.hasAttribute("data-mana-generated"))
			if (
				!chat.hasAttribute("data-ephemeral") ||
				notices.some((notice) => notice !== generated)
			)
				generated?.remove()
			if (chat.hasAttribute("data-ephemeral") && !notices.length) {
				const notice = document.createElement("ephemeral-notice")
				notice.setAttribute("data-mana-generated", "")
				notice.innerHTML =
					'Only you can see this • <button type="button" data-dismiss>Dismiss message</button>'
				chat.append(notice)
			}
		}
		for (const forwarded of within(root, ".mkdc forwarded-message")) {
			if (!forwarded.querySelector(":scope > small")) {
				const header = document.createElement("small")
				header.textContent = "Forwarded"
				forwarded.prepend(header)
			}
		}
		for (const spoiler of within(root, ".mkdc spoiler-media, .mkdc spoiler-content")) {
			const disclosure = spoiler.querySelector(":scope > details[data-spoiler]")
			if (disclosure) {
				spoiler.toggleAttribute("data-revealed", disclosure.open)
				continue
			}
			let cover = spoiler.querySelector(":scope > button[data-cover]")
			let content = spoiler.querySelector(":scope > media-content")
			if (
				!content &&
				spoiler.localName === "spoiler-content" &&
				[...spoiler.children].filter((child) => child !== cover).length === 1
			)
				content = [...spoiler.children].find((child) => child !== cover)
			if (!content) {
				content = document.createElement("media-content")
				content.append(...[...spoiler.childNodes].filter((node) => node !== cover))
				spoiler.prepend(content)
			}
			if (!cover) {
				cover = document.createElement("button")
				cover.type = "button"
				cover.setAttribute("data-cover", "")
				cover.setAttribute(
					"aria-label",
					spoiler.localName === "spoiler-media"
						? "Reveal media spoiler"
						: "Reveal component spoiler",
				)
				spoiler.append(cover)
			}
			const revealed = spoiler.hasAttribute("data-revealed")
			content.inert = !revealed
			if (revealed) content.removeAttribute("aria-hidden")
			else content.setAttribute("aria-hidden", "true")
			cover.setAttribute("aria-expanded", String(revealed))
		}
		for (const chat of within(root, ".mkdc chat[data-compact]")) {
			const time = chat.querySelector(":scope > time")
			const author = chat.querySelector(":scope > author")
			if (
				time &&
				author &&
				author.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING
			)
				author.before(time)
		}
		for (const body of within(root, ".mkdc dialog:not([data-media-viewer]) modal-body")) {
			modalLayouts.observe(body)
			for (const child of body.children) modalLayouts.observe(child)
		}
		for (const media of within(root, ".mkdc video[controls], .mkdc audio[controls]")) {
			if (media.parentElement?.matches("media-player")) continue
			const player = document.createElement("media-player")
			const audio = media instanceof HTMLAudioElement
			player.toggleAttribute("data-audio", audio)
			media.before(player)
			player.append(media)
			media.controls = false
			if (audio) {
				const metadata = document.createElement("player-metadata")
				const icon = document.createElement("file-icon")
				icon.dataset.type = "audio"
				icon.setAttribute("aria-hidden", "true")
				const name = document.createElement("span")
				const url =
					media.currentSrc || media.src || media.querySelector("source")?.src || ""
				try {
					name.textContent =
						media.dataset.filename ||
						decodeURIComponent(new URL(url, document.baseURI).pathname.split("/").pop())
				} catch {
					name.textContent = "Audio"
				}
				metadata.append(icon, name)
				player.append(metadata)
			} else {
				const overlay = document.createElement("button")
				overlay.type = "button"
				overlay.dataset.player = "play"
				overlay.setAttribute("data-overlay", "")
				overlay.setAttribute("aria-label", "Play video")
				overlay.innerHTML =
					'<discord-icon data-icon="play" aria-hidden="true"></discord-icon>'
				player.append(overlay)
			}
			const controls = document.createElement("player-controls")
			controls.innerHTML =
				'<button type="button" data-player="play" aria-label="Play"><discord-icon data-icon="play" aria-hidden="true"></discord-icon></button><player-time></player-time><input type="range" data-player="seek" aria-label="Seek" min="0" max="1000" step="1" value="0"><player-volume><button type="button" data-player="mute" aria-label="Mute"><discord-icon data-icon="volume" aria-hidden="true"></discord-icon></button><input type="range" data-player="volume" aria-label="Volume" min="0" max="100" step="1" value="100"></player-volume>'
			if (!audio)
				controls.insertAdjacentHTML(
					"beforeend",
					'<button type="button" data-player="fullscreen" aria-label="Full screen"><discord-icon data-icon="fullscreen" aria-hidden="true"></discord-icon></button>',
				)
			player.append(controls)
			for (const type of [
				"play",
				"pause",
				"ended",
				"timeupdate",
				"loadedmetadata",
				"durationchange",
				"volumechange",
			])
				media.addEventListener(type, () => renderPlayer(media))
			media.addEventListener("error", () =>
				setState(player, "error", "This media could not be loaded."),
			)
			renderPlayer(media)
		}
		for (const embed of within(root, ".mkdc embed-card")) {
			let body = embed.querySelector(":scope > embed-body")
			if (!body) {
				body = document.createElement("embed-body")
				body.append(...embed.childNodes)
				embed.append(body)
			}
		}
		for (const upload of within(root, ".mkdc file-upload")) {
			upload.setAttribute("data-mana-upload", "")
			if (!upload.querySelector("upload-prompt")) {
				const prompt = document.createElement("upload-prompt")
				prompt.innerHTML =
					'<discord-icon data-icon="upload" aria-hidden="true"></discord-icon><p>Drop files here or <button type="button" data-file-browse>browse</button></p>'
				upload.append(prompt)
			}
			if (!upload.querySelector("upload-files"))
				upload.append(document.createElement("upload-files"))
		}
		for (const file of within(root, ".mkdc :is(file, file-attachment)")) {
			const link = file.querySelector("a[download], a[href]")
			const name = (file.dataset.filename || link?.textContent.trim() || "").toLowerCase()
			const extension = name.split(".").pop()
			const mime = file.dataset.mime || ""
			let type = file.dataset.type
			if (!Object.hasOwn(fileTypes, type) && type !== "unknown") {
				type = "unknown"
				for (const [kind, extensions] of Object.entries(fileTypes))
					if (extensions.includes(extension)) {
						type = kind
						break
					}
				if (mime.startsWith("image/"))
					type = mime.includes("photoshop")
						? "ps"
						: mime.includes("svg")
							? "webcode"
							: "image"
				if (mime.startsWith("video/")) type = "video"
				if (mime.startsWith("audio/")) type = "audio"
			}
			if (file.dataset.manaFileType !== type) file.dataset.manaFileType = type
			const size = file.querySelector("file-info small")
			if (size && file.hasAttribute("data-size")) {
				const bytes = Math.max(0, Number(file.dataset.size) || 0)
				const unit = Math.min(5, Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)))
				const text = `${(bytes / 1024 ** unit).toFixed(unit ? 2 : 0)} ${["bytes", "KB", "MB", "GB", "TB", "PB"][unit]}`
				if (size.textContent !== text) size.textContent = text
			}
		}
		for (const button of within(root, ".mkdc button[data-reaction]")) {
			const count = Math.max(0, Number(button.dataset.count) || 0)
			if (!button.hasAttribute("aria-pressed")) button.setAttribute("aria-pressed", "false")
			let label = button.querySelector("reaction-count")
			if (!label) {
				label = document.createElement("reaction-count")
				label.setAttribute("aria-hidden", "true")
				button.append(label)
			}
			if (label.textContent !== String(count)) label.textContent = String(count)
			button.setAttribute(
				"aria-label",
				`${button.dataset.label || button.dataset.reaction}: ${count} reactions`,
			)
		}
		for (const details of within(root, ".mkdc details[data-select]")) renderSelect(details)
		for (const poll of within(root, ".mkdc poll")) renderPoll(poll)
		renderTimes(root)
		for (const icon of within(root, ".mkdc discord-icon")) {
			if (
				!icon.hasAttribute("aria-hidden") &&
				!icon.hasAttribute("aria-label") &&
				!icon.hasAttribute("aria-labelledby") &&
				!icon.hasAttribute("title") &&
				!icon.hasAttribute("role")
			)
				icon.setAttribute("aria-hidden", "true")
		}
	}

	const openModal = (target) => {
		const dialog = typeof target === "string" ? document.getElementById(target) : target
		if (!(dialog instanceof HTMLDialogElement) || !dialog.closest(".mkdc")) return
		if (!dialog.open) dialog.showModal()
		return dialog
	}

	const renderMedia = (dialog) => {
		const session = mediaSessions.get(dialog)
		if (!session) return
		const link = session.items[session.index]
		const chat = link.closest("chat")
		const avatar = dialog.querySelector("header > img")
		const author = dialog.querySelector("media-author > strong")
		const time = dialog.querySelector("media-author > time")
		avatar.hidden = !chat?.querySelector(":scope > img")
		if (!avatar.hidden) avatar.src = chat.querySelector(":scope > img").src
		author.textContent = chat?.querySelector(":scope > author")?.textContent || "Media"
		const sourceTime = chat?.querySelector(":scope > time")
		time.textContent = sourceTime?.textContent || ""
		if (sourceTime?.dateTime) time.dateTime = sourceTime.dateTime
		else {
			time.removeAttribute("datetime")
			time.removeAttribute("data-tooltip")
			time.removeAttribute("aria-label")
		}
		const thumbnails = dialog.querySelector("media-thumbnails")
		thumbnails.replaceChildren()
		for (const [index, item] of session.items.entries()) {
			const button = document.createElement("button")
			button.type = "button"
			button.dataset.viewer = "index"
			button.dataset.index = String(index)
			button.setAttribute("aria-label", `View media ${index + 1}`)
			button.setAttribute("aria-current", String(index === session.index))
			const image = item.querySelector("img")
			if (image) {
				const copy = image.cloneNode()
				copy.alt = ""
				button.append(copy)
			}
			thumbnails.append(button)
		}
		thumbnails.hidden = session.items.length < 2
		const stage = dialog.querySelector("media-stage")
		for (const media of stage.querySelectorAll("video, audio")) media.pause()
		stage.replaceChildren()
		stage.removeAttribute("data-zoomed")
		const zoom = dialog.querySelector('[data-viewer="zoom"]')
		zoom.setAttribute("aria-pressed", "false")
		let url
		try {
			url = new URL(link.href, document.baseURI)
		} catch {
			return
		}
		if (
			!["http:", "https:", "blob:", "file:"].includes(url.protocol) &&
			!(url.protocol === "data:" && /^data:(image|video|audio)\//i.test(url.href))
		)
			return
		const type =
			link.dataset.mediaType ||
			(/\.(mp4|webm|mov)(?:$|\?)/i.test(url.href)
				? "video"
				: /\.(mp3|ogg|wav)(?:$|\?)/i.test(url.href)
					? "audio"
					: "image")
		const media = document.createElement(
			type === "video" ? "video" : type === "audio" ? "audio" : "img",
		)
		media.src = url.href
		if (media instanceof HTMLImageElement)
			media.alt = link.querySelector("img")?.alt || link.dataset.caption || "Media preview"
		else {
			media.controls = true
			media.preload = "metadata"
		}
		zoom.disabled = !(media instanceof HTMLImageElement)
		media.addEventListener(
			"error",
			() => {
				const error = document.createElement("p")
				error.textContent = "This media could not be loaded. Try opening the original."
				stage.replaceChildren(error)
			},
			{ once: true },
		)
		stage.append(media)
		dialog.querySelector("media-caption").textContent =
			`${session.index + 1} / ${session.items.length} · ${link.dataset.caption || link.querySelector("img")?.alt || "Media preview"}`
		for (const button of dialog.querySelectorAll(
			'[data-viewer="previous"], [data-viewer="next"]',
		))
			button.disabled = session.items.length < 2
		for (const anchor of dialog.querySelectorAll("a[data-original]")) anchor.href = url.href
	}

	let tooltip = null
	let tooltipOwner = null
	let tooltipTimer = null
	const hideTooltip = () => {
		clearTimeout(tooltipTimer)
		tooltipTimer = null
		if (tooltipOwner && tooltip) {
			const ids = (tooltipOwner.getAttribute("aria-describedby") || "")
				.split(/\s+/)
				.filter((id) => id && id !== tooltip.id)
			if (ids.length) tooltipOwner.setAttribute("aria-describedby", ids.join(" "))
			else tooltipOwner.removeAttribute("aria-describedby")
		}
		tooltip?.remove()
		tooltip = null
		tooltipOwner = null
	}

	window.addEventListener("resize", () => {
		positionMenus()
		hideTooltip()
	})
	document.addEventListener(
		"scroll",
		() => {
			positionMenus()
			if (tooltip || !tooltipOwner?.matches(":hover, :focus-within")) hideTooltip()
		},
		{ capture: true, passive: true },
	)

	let pointerDown = false
	document.addEventListener(
		"pointerdown",
		() => {
			pointerDown = true
		},
		true,
	)
	for (const type of ["pointerup", "pointercancel"])
		document.addEventListener(
			type,
			() => {
				pointerDown = false
			},
			true,
		)

	document.addEventListener("click", (event) => {
		if (!(event.target instanceof Element) || event.defaultPrevented) return
		const target = event.target
		for (const details of document.querySelectorAll(
			".mkdc details:is([data-menu], [data-select])[open]",
		)) {
			if (!details.contains(target)) {
				const restore = details.contains(document.activeElement)
				details.open = false
				if (restore) details.querySelector(":scope > summary")?.focus()
			}
		}
		const mediaViewer = target.closest(".mkdc dialog[data-media-viewer][data-dismiss-outside]")
		if (
			mediaViewer &&
			!target.closest(
				"media-stage > img, media-stage > video, media-stage > audio, media-player, button, a, input, media-author",
			)
		) {
			event.preventDefault()
			mediaViewer.close("cancel")
			return
		}
		if (
			target instanceof HTMLDialogElement &&
			target.closest(".mkdc") &&
			target.hasAttribute("data-dismiss-outside")
		) {
			const rect = target.getBoundingClientRect()
			if (
				event.clientX < rect.left ||
				event.clientX > rect.right ||
				event.clientY < rect.top ||
				event.clientY > rect.bottom
			)
				target.close("cancel")
		}
		const control = target.closest("button, a, [role='option']")
		const root = control?.closest(".mkdc")
		if (!root) return
		if (
			control.matches(':disabled, [aria-disabled="true"]') ||
			control.closest('[inert], [aria-busy="true"]')
		) {
			event.preventDefault()
			return
		}
		if (control.matches("a[data-button]")) return
		if (control.matches("button[data-spoiler]")) {
			event.preventDefault()
			control.setAttribute("data-revealed", "")
			control.setAttribute("aria-expanded", "true")
			control.removeAttribute("aria-label")
			for (const content of control.querySelectorAll(':scope > span[aria-hidden="true"]'))
				content.removeAttribute("aria-hidden")
		} else if (control.matches("button[data-cover]")) {
			const spoiler = control.closest("spoiler-media, spoiler-content")
			if (!spoiler || !root.contains(spoiler)) return
			event.preventDefault()
			spoiler.setAttribute("data-revealed", "")
			control.setAttribute("aria-expanded", "true")
			spoiler.firstElementChild?.removeAttribute("inert")
			spoiler.firstElementChild?.removeAttribute("aria-hidden")
			if (!spoiler.hasAttribute("tabindex")) spoiler.tabIndex = -1
			spoiler.focus({ preventScroll: true })
		} else if (control.matches("button[data-dismiss]")) {
			const message = control.closest("[data-ephemeral]")
			if (!message || message === root || !root.contains(message)) return
			event.preventDefault()
			runAction(control, "dismiss", { message }, () => {
				message.hidden = true
				if (!root.hasAttribute("tabindex")) root.tabIndex = -1
				root.focus({ preventScroll: true })
			})
		} else if (control.hasAttribute("data-modal-open")) {
			event.preventDefault()
			openModal(control.dataset.modalOpen)
		} else if (control.hasAttribute("data-modal-close")) {
			event.preventDefault()
			control.closest("dialog")?.close(control.value || "cancel")
		} else if (control.hasAttribute("data-player")) {
			event.preventDefault()
			const player = control.closest("media-player")
			const media = player.querySelector("video, audio")
			if (control.dataset.player === "play") {
				if (media.paused)
					media
						.play()
						.catch(() =>
							setState(player, "error", "Playback could not start. Try again."),
						)
				else media.pause()
			} else if (control.dataset.player === "mute") media.muted = !media.muted
			else if (control.dataset.player === "fullscreen") {
				if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
				else
					player
						.requestFullscreen?.()
						.catch(() => setState(player, "error", "Full screen is unavailable."))
			}
			renderPlayer(media)
		} else if (control.hasAttribute("data-file-browse")) {
			event.preventDefault()
			control.closest("file-upload")?.querySelector('input[type="file"]')?.click()
		} else if (control.hasAttribute("data-file-remove")) {
			event.preventDefault()
			const input = control.closest("file-upload").querySelector('input[type="file"]')
			const transfer = new DataTransfer()
			for (const [index, file] of [...input.files].entries())
				if (index !== Number(control.dataset.fileRemove)) transfer.items.add(file)
			input.files = transfer.files
			input.dispatchEvent(new Event("change", { bubbles: true }))
		} else if (control.matches("a[data-media]")) {
			if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
			event.preventDefault()
			const gallery = control.closest("media-gallery")
			const items = gallery
				? [...gallery.querySelectorAll("a[data-media]")].filter(
						(link) =>
							!link.closest(
								"[inert], spoiler-media:not([data-revealed]), spoiler-content:not([data-revealed])",
							),
					)
				: [control]
			let dialog = viewers.get(root)
			if (!dialog?.isConnected) {
				dialog = document.createElement("dialog")
				dialog.setAttribute("data-media-viewer", "")
				dialog.setAttribute("data-dismiss-outside", "")
				dialog.setAttribute("aria-label", "Media viewer")
				// Constant library markup only; URLs and captions are assigned through DOM properties.
				dialog.innerHTML =
					'<header><img alt=""><media-author><strong></strong><time></time></media-author><media-toolbar><button type="button" data-viewer="zoom" aria-label="Zoom image" aria-pressed="false"><discord-icon data-icon="zoom" aria-hidden="true"></discord-icon></button><a data-original target="_blank" rel="noopener noreferrer" aria-label="Open original"><discord-icon data-icon="arrow" aria-hidden="true"></discord-icon></a><a data-original download aria-label="Download"><discord-icon data-icon="download" aria-hidden="true"></discord-icon></a></media-toolbar><button type="button" data-modal-close aria-label="Close media viewer" autofocus><discord-icon data-icon="close" aria-hidden="true"></discord-icon></button></header><button type="button" data-viewer="previous" aria-label="Previous media"><discord-icon data-icon="previous" aria-hidden="true"></discord-icon></button><media-stage></media-stage><button type="button" data-viewer="next" aria-label="Next media"><discord-icon data-icon="next" aria-hidden="true"></discord-icon></button><media-caption aria-live="polite"></media-caption><media-thumbnails></media-thumbnails>'
				root.append(dialog)
				viewers.set(root, dialog)
			}
			mediaSessions.set(dialog, { items, index: Math.max(0, items.indexOf(control)) })
			renderMedia(dialog)
			openModal(dialog)
		} else if (control.hasAttribute("data-viewer")) {
			event.preventDefault()
			const dialog = control.closest("dialog")
			const session = mediaSessions.get(dialog)
			if (!session) return
			if (control.dataset.viewer === "zoom") {
				const stage = dialog.querySelector("media-stage")
				const image = stage.querySelector("img")
				if (!image) return
				const zoomed = stage.toggleAttribute("data-zoomed")
				image.style.width = zoomed
					? `${Math.max(image.naturalWidth, stage.clientWidth * 2)}px`
					: ""
				control.setAttribute("aria-pressed", String(zoomed))
			} else {
				session.index =
					control.dataset.viewer === "index"
						? Number(control.dataset.index)
						: (session.index +
								(control.dataset.viewer === "next" ? 1 : -1) +
								session.items.length) %
							session.items.length
				renderMedia(dialog)
				if (control.dataset.viewer === "index")
					dialog
						.querySelector('media-thumbnails [aria-current="true"]')
						?.focus({ preventScroll: true })
			}
		} else if (control.matches("button[data-reaction]")) {
			event.preventDefault()
			const selected = control.getAttribute("aria-pressed") !== "true"
			const count = Math.max(0, (Number(control.dataset.count) || 0) + (selected ? 1 : -1))
			runAction(
				control,
				"reaction",
				{ emoji: control.dataset.reaction, selected, count },
				() => {
					control.dataset.count = String(count)
					control.setAttribute("aria-pressed", String(selected))
					refresh(control)
				},
			)
		} else if (control.hasAttribute("data-select-remove")) {
			event.preventDefault()
			const details = control.closest("details[data-select]")
			const option = [...details.querySelectorAll('[role="option"][data-value]')].find(
				(option) => option.dataset.value === control.dataset.selectRemove,
			)
			selectOption(details, option)
			details.querySelector(":scope > summary")?.focus({ preventScroll: true })
		} else if (control.hasAttribute("data-select-done")) {
			event.preventDefault()
			const details = control.closest("details[data-select]")
			details.open = false
			details.querySelector(":scope > summary")?.focus()
		} else if (control.matches('[role="option"][data-value]')) {
			const details = control.closest("details[data-select]")
			if (!details || !root.contains(details)) return
			event.preventDefault()
			setTimeout(() => selectOption(details, control), 0)
		} else if (control.hasAttribute("data-reply-to")) {
			const message = document.getElementById(control.dataset.replyTo)
			if (message?.closest(".mkdc")) {
				event.preventDefault()
				message.scrollIntoView({
					block: "center",
					behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
						? "instant"
						: "smooth",
				})
				if (!message.hasAttribute("tabindex")) message.tabIndex = -1
				message.focus({ preventScroll: true })
				message.setAttribute("data-highlight", "")
				setTimeout(() => message.removeAttribute("data-highlight"), 1800)
			}
		} else if (
			control.hasAttribute("data-action") &&
			!(control instanceof HTMLButtonElement && control.type === "submit" && control.form)
		) {
			event.preventDefault()
			runAction(control, "button", { value: control.dataset.value ?? control.value ?? "" })
		}
		const menu = control.closest("details[data-menu]")
		if (menu && root.contains(menu) && !control.closest("summary")) {
			menu.open = false
			menu.querySelector(":scope > summary")?.focus({ preventScroll: true })
		}
	})

	document.addEventListener("submit", (event) => {
		const form = event.target
		if (
			!(form instanceof HTMLFormElement) ||
			!form.matches(".mkdc form:is([data-action], [data-poll])") ||
			event.defaultPrevented
		)
			return
		event.preventDefault()
		if (
			!form.reportValidity() ||
			form.closest('[aria-busy="true"]') ||
			form.querySelector('[aria-busy="true"]')
		)
			return
		for (const details of form.querySelectorAll("details[data-select]")) {
			const count = details.querySelectorAll('[role="option"][aria-selected="true"]').length
			if (count < (Number(details.dataset.min) || 0)) {
				setState(details, "error", "Choose the required number of options.")
				details.open = true
				return
			}
		}
		const formData = new FormData(form, event.submitter)
		const poll = form.hasAttribute("data-poll") ? form.closest("poll") : null
		if (poll) {
			renderPoll(poll)
			if (poll.hasAttribute("data-closed")) return
			const chosen = [...form.querySelectorAll("poll-option input:checked")].map(
				(input) => input.value,
			)
			if (
				!chosen.length ||
				chosen.length < (Number(form.dataset.min) || 1) ||
				chosen.length > (Number(form.dataset.max) || Infinity)
			) {
				setState(form, "error", "Choose the allowed number of answers.")
				return
			}
			const previous = pollSelections.get(poll) || []
			runAction(form, "poll", { values: chosen, formData }, () => {
				for (const option of poll.querySelectorAll("poll-option")) {
					const value = option.querySelector("input")?.value
					option.dataset.votes = String(
						Math.max(
							0,
							(Number(option.dataset.votes) || 0) +
								Number(chosen.includes(value)) -
								Number(previous.includes(value)),
						),
					)
				}
				if (poll.hasAttribute("data-total") && !previous.length)
					poll.dataset.total = String((Number(poll.dataset.total) || 0) + 1)
				pollSelections.set(poll, chosen)
				poll.setAttribute("data-voted", "")
				renderPoll(poll)
			})
		} else
			runAction(form, "submit", { formData, submitter: event.submitter }, () => {
				if (form.hasAttribute("data-close-on-submit"))
					form.closest("dialog")?.close("submit")
			})
	})

	document.addEventListener("input", (event) => {
		const input = event.target
		if (!(input instanceof HTMLElement) || !input.closest(".mkdc")) return
		if (input.matches("input, textarea, select") && input.validity?.valid)
			input.removeAttribute("aria-invalid")
		if (input.matches('media-player input[type="range"]')) {
			const media = input.closest("media-player").querySelector("video, audio")
			if (input.dataset.player === "seek" && Number.isFinite(media.duration))
				media.currentTime = (Number(input.value) / 1000) * media.duration
			if (input.dataset.player === "volume") {
				media.muted = false
				media.volume = Number(input.value) / 100
			}
			renderPlayer(media)
			return
		}
		if (!input.matches('details[data-select] input[type="search"]')) return
		const details = input.closest("details[data-select]")
		const query = input.value.trim().toLocaleLowerCase()
		let visible = 0
		for (const option of details.querySelectorAll('[role="option"][data-value]')) {
			option.hidden = !(option.dataset.search || option.textContent)
				.toLocaleLowerCase()
				.includes(query)
			if (!option.hidden) visible++
		}
		let empty = details.querySelector("select-empty")
		if (!empty) {
			empty = document.createElement("select-empty")
			empty.textContent = "No results"
			empty.setAttribute("role", "status")
			details.querySelector("select-panel")?.append(empty)
		}
		empty.hidden = visible > 0
	})
	document.addEventListener(
		"invalid",
		(event) => {
			if (event.target instanceof HTMLElement && event.target.closest(".mkdc"))
				event.target.setAttribute("aria-invalid", "true")
		},
		true,
	)
	document.addEventListener("change", (event) => {
		const input = event.target
		if (
			!(input instanceof HTMLInputElement) ||
			!input.matches('.mkdc file-upload input[type="file"]')
		)
			return
		let output = input.parentElement.querySelector("output")
		if (!output) {
			output = document.createElement("output")
			output.setAttribute("aria-live", "polite")
			input.parentElement.append(output)
		}
		output.textContent =
			[...input.files].map((file) => file.name).join(", ") || "No files selected"
		const rows = input.closest("file-upload").querySelector("upload-files")
		rows?.replaceChildren()
		for (const [index, file] of [...input.files].entries()) {
			const row = document.createElement("file")
			row.dataset.filename = file.name
			row.dataset.size = String(file.size)
			const info = document.createElement("file-info")
			info.textContent = file.name
			const remove = document.createElement("button")
			remove.type = "button"
			remove.dataset.fileRemove = String(index)
			remove.setAttribute("aria-label", `Remove ${file.name}`)
			remove.innerHTML = '<discord-icon data-icon="trash" aria-hidden="true"></discord-icon>'
			row.append(info, remove)
			rows?.append(row)
		}
	})
	for (const type of ["dragover", "dragleave", "drop"])
		document.addEventListener(type, (event) => {
			const upload =
				event.target instanceof Element ? event.target.closest(".mkdc file-upload") : null
			if (!upload) return
			const input = upload.querySelector('input[type="file"]')
			if (!input || input.disabled) return
			event.preventDefault()
			upload.toggleAttribute("data-dragging", type === "dragover")
			if (type === "drop") {
				const transfer = new DataTransfer()
				for (const file of [...event.dataTransfer.files].slice(
					0,
					input.multiple ? undefined : 1,
				))
					transfer.items.add(file)
				input.files = transfer.files
				input.dispatchEvent(new Event("change", { bubbles: true }))
			}
		})
	document.addEventListener("reset", (event) => {
		if (!(event.target instanceof HTMLFormElement) || !event.target.closest(".mkdc")) return
		queueMicrotask(() => {
			for (const details of event.target.querySelectorAll("details[data-select]")) {
				for (const option of details.querySelectorAll('[role="option"]')) {
					option.hidden = false
					option.setAttribute(
						"aria-selected",
						String(option.hasAttribute("data-default")),
					)
				}
				const empty = details.querySelector("select-empty")
				if (empty) empty.hidden = true
				renderSelect(details)
				setState(details)
			}
			for (const field of event.target.querySelectorAll('[aria-invalid="true"]'))
				field.removeAttribute("aria-invalid")
			for (const output of event.target.querySelectorAll("file-upload output"))
				output.textContent = "No files selected"
			for (const rows of event.target.querySelectorAll("upload-files")) rows.replaceChildren()
			setState(event.target)
		})
	})

	document.addEventListener("keydown", (event) => {
		if (
			!(event.target instanceof Element) ||
			event.defaultPrevented ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey
		)
			return
		if (event.key === "Escape") hideTooltip()
		const viewer = event.target.closest("dialog[data-media-viewer]")
		if (viewer && !event.target.closest("input, textarea, select, video, audio")) {
			if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
				event.preventDefault()
				viewer
					.querySelector(
						`[data-viewer="${event.key === "ArrowRight" ? "next" : "previous"}"]`,
					)
					.click()
			}
			return
		}
		if (
			event.target.matches(".mkdc collapsible > details[data-collapsible-item] > summary") &&
			["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
		) {
			const headings = [
				...event.target
					.closest("collapsible")
					.querySelectorAll(":scope > details[data-collapsible-item] > summary"),
			]
			const index = headings.indexOf(event.target)
			const next = {
				ArrowUp: index - 1,
				ArrowDown: (index + 1) % headings.length,
				Home: 0,
				End: -1,
			}
			event.preventDefault()
			headings.at(next[event.key]).focus()
			return
		}
		const details = event.target.closest(".mkdc details:is([data-menu], [data-select])")
		if (!details || details.closest('[aria-busy="true"]')) return
		const summary = details.querySelector(":scope > summary")
		if (event.key === "Escape" && details.open) {
			event.preventDefault()
			details.open = false
			summary?.focus()
			return
		}
		const search = event.target.matches('input[type="search"]')
		if (
			event.target.closest("textarea, select, [contenteditable='true']") ||
			(event.target.matches("input") && !search)
		)
			return
		const option = event.target.closest('[role="option"][data-value]')
		if (option && ["Enter", " "].includes(event.key)) {
			event.preventDefault()
			option.click()
			return
		}
		if (search && !["ArrowDown", "ArrowUp"].includes(event.key)) return
		const navigation = ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
		const typed = event.key.length === 1 && event.key !== " " && !search
		if (!navigation && !typed) return
		event.preventDefault()
		details.open = true
		const selector = details.hasAttribute("data-select")
			? '[role="option"][data-value]'
			: "menu button, menu a[href]"
		const items = [...details.querySelectorAll(selector)].filter(
			(item) =>
				item.closest("details") === details &&
				!item.matches(':disabled, [aria-disabled="true"]') &&
				!item.closest("[hidden], [inert]") &&
				item.getClientRects().length,
		)
		if (!items.length) return
		let index = items.indexOf(event.target.closest(selector))
		if (typed) {
			const previous = selectSearch.get(details)
			const query =
				previous && Date.now() - previous.time < 700
					? previous.query + event.key.toLocaleLowerCase()
					: event.key.toLocaleLowerCase()
			selectSearch.set(details, { query, time: Date.now() })
			index = items.findIndex((item) =>
				(
					item.dataset.label ||
					item.querySelector("option-text > span")?.textContent ||
					item.textContent
				)
					.trim()
					.toLocaleLowerCase()
					.startsWith(query),
			)
			if (index < 0) return
		} else if (event.key === "Home") index = 0
		else if (event.key === "End") index = items.length - 1
		else if (index === -1) index = event.key === "ArrowUp" ? items.length - 1 : 0
		else index = (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
		if (details.hasAttribute("data-select"))
			for (const item of items) item.tabIndex = item === items[index] ? 0 : -1
		items[index].focus()
		items[index].scrollIntoView({ block: "nearest" })
	})

	document.addEventListener(
		"toggle",
		(event) => {
			if (
				event.target instanceof HTMLDetailsElement &&
				event.target.matches(".mkdc details[data-spoiler]")
			)
				event.target
					.closest("spoiler-media, spoiler-content")
					?.toggleAttribute("data-revealed", event.target.open)
			const details = event.target
			if (!(details instanceof HTMLDetailsElement)) return
			if (details.matches(".mkdc details[data-menu][open]")) {
				positionMenus()
				return
			}
			if (!details.matches(".mkdc details[data-select][open]")) return
			if (
				details.contains(document.activeElement) &&
				document.activeElement !== details.querySelector(":scope > summary")
			)
				return
			const search = details.querySelector('input[type="search"]')
			if (search) {
				search.focus({ preventScroll: true })
				return
			}
			const options = [...details.querySelectorAll('[role="option"][data-value]')].filter(
				(option) =>
					!option.matches(':disabled, [aria-disabled="true"]') &&
					!option.closest("[hidden], [inert]"),
			)
			const active =
				options.find((option) => option.getAttribute("aria-selected") === "true") ??
				options[0]
			for (const option of options) option.tabIndex = option === active ? 0 : -1
			active?.focus({ preventScroll: true })
		},
		true,
	)
	document.addEventListener("focusout", (event) => {
		if (pointerDown || !(event.target instanceof Element)) return
		const details = event.target.closest(".mkdc details:is([data-menu], [data-select])[open]")
		if (
			details &&
			!(event.relatedTarget instanceof Node && details.contains(event.relatedTarget))
		)
			queueMicrotask(() => {
				if (!details.contains(document.activeElement)) details.open = false
			})
	})
	document.addEventListener(
		"close",
		(event) => {
			if (!(event.target instanceof HTMLDialogElement) || !event.target.closest(".mkdc"))
				return
			for (const media of event.target.querySelectorAll("video, audio")) media.pause()
			hideTooltip()
			event.target.dispatchEvent(
				new CustomEvent("mana:close", {
					bubbles: true,
					detail: { value: event.target.returnValue },
				}),
			)
		},
		true,
	)

	for (const type of ["pointerover", "focusin"])
		document.addEventListener(type, (event) => {
			if (!(event.target instanceof Element)) return
			const owner = event.target.closest(".mkdc [data-tooltip]")
			if (!owner || owner === tooltipOwner) return
			hideTooltip()
			tooltipOwner = owner
			tooltipTimer = setTimeout(
				() => {
					if (
						tooltipOwner !== owner ||
						!owner.isConnected ||
						owner.closest("[hidden], [inert]") ||
						!owner.matches(":hover, :focus-within")
					)
						return
					tooltip = document.createElement("div")
					tooltip.setAttribute("data-mana-tooltip", "")
					tooltip.setAttribute("role", "tooltip")
					tooltip.id = `mana-tooltip-${crypto.randomUUID()}`
					tooltip.textContent = owner.dataset.tooltip
					const caret = document.createElementNS("http://www.w3.org/2000/svg", "svg")
					caret.setAttribute("width", "16")
					caret.setAttribute("height", "10")
					caret.setAttribute("viewBox", "0 0 16 10")
					caret.setAttribute("aria-hidden", "true")
					caret.innerHTML = `<path d="M10.3426 7.0715C9.14163 8.57272 6.85837 8.57272 5.65739 7.0715L0 -0.000244141L16 -0.000244141L10.3426 7.0715Z"/><mask id="${tooltip.id}-caret" maskUnits="userSpaceOnUse" x="0" y="-1" width="16" height="10"><path fill="white" d="M10.3426 7.0715C9.14163 8.57272 6.85837 8.57272 5.65739 7.0715L0 -0.000244141L16 -0.000244141L10.3426 7.0715Z"/></mask><g mask="url(#${tooltip.id}-caret)"><path d="M9.93457 6.84546C8.93433 8.06766 7.06567 8.06766 6.06543 6.84546L0.0546875 -0.500244L15.9453 -0.500244L9.93457 6.84546Z"/></g>`
					tooltip.append(caret)
					;(owner.closest("dialog") || owner.closest(".mkdc")).append(tooltip)
					owner.setAttribute(
						"aria-describedby",
						[owner.getAttribute("aria-describedby"), tooltip.id]
							.filter(Boolean)
							.join(" "),
					)
					const rect = owner.getBoundingClientRect()
					const left = Math.max(
						8,
						Math.min(
							rect.left + rect.width / 2 - tooltip.offsetWidth / 2,
							innerWidth - tooltip.offsetWidth - 8,
						),
					)
					const above = rect.top >= tooltip.offsetHeight + 16
					tooltip.dataset.placement = above ? "top" : "bottom"
					tooltip.style.left = `${left}px`
					tooltip.style.top = `${Math.max(8, Math.min(above ? rect.top - tooltip.offsetHeight - 8 : rect.bottom + 8, innerHeight - tooltip.offsetHeight - 8))}px`
					tooltip.style.setProperty(
						"--mana-tooltip-caret",
						`${Math.max(8, Math.min(tooltip.offsetWidth - 8, rect.left + rect.width / 2 - left))}px`,
					)
				},
				owner.matches("time") ? 750 : 0,
			)
		})
	for (const type of ["pointerout", "focusout"])
		document.addEventListener(type, (event) => {
			if (
				!tooltipOwner ||
				!(event.target instanceof Node) ||
				!tooltipOwner.contains(event.target)
			)
				return
			if (event.relatedTarget instanceof Node && tooltipOwner.contains(event.relatedTarget))
				return
			if (type === "pointerout" && tooltipOwner.contains(document.activeElement)) return
			hideTooltip()
		})

	window.Mana = Object.freeze({ refresh, setState, openModal })
	refresh()
	const queued = new Set()
	let scheduled = false
	new MutationObserver((records) => {
		for (const record of records) {
			if (
				record.target instanceof Element &&
				record.target.closest(".mkdc") &&
				!record.target.closest("[data-mana-tooltip]")
			)
				queued.add(record.target.closest(".mkdc"))
			for (const node of record.addedNodes)
				if (
					node instanceof Element &&
					(node.matches(".mkdc") || node.querySelector(".mkdc"))
				)
					queued.add(node)
		}
		if (scheduled || !queued.size) return
		scheduled = true
		queueMicrotask(() => {
			scheduled = false
			const roots = [...queued]
			queued.clear()
			for (const root of roots) if (root.isConnected) refresh(root)
		})
	}).observe(document.documentElement, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: [
			"datetime",
			"data-format",
			"data-edited",
			"data-ephemeral",
			"data-revealed",
			"data-count",
			"data-size",
			"data-filename",
			"data-mime",
			"data-type",
			"data-votes",
			"data-total",
			"data-expires",
		],
	})
	setInterval(() => {
		if (!document.hidden) {
			renderTimes()
			for (const poll of document.querySelectorAll(".mkdc poll[data-expires]"))
				renderPoll(poll)
		}
	}, 30000)
})()

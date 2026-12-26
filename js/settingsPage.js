//SETTINGS PAGE
//Each entry in "sections" becomes a tab, and its build function fills the tab in. To add a section, add an entry.
//The settings themselves (and their default values) are defined in settings.js.
//This runs every time the page is opened, so everything stays inside of a function to avoid declaring things twice.
(function() {
	const sections = [
		{id:'ui', title:'UI', build:buildUI},
		{id:'defaults', title:'Defaults', build:buildDefaults}
	];

	//HELPERS
	//element('div', {className:'padding', onclick:...}, child, 'text', ...)
	function element(tag, properties = {}, ...children) {
		const created = Object.assign(document.createElement(tag), properties);
		created.append(...children);
		return created;
	}
	function panel(title, description, ...children) {
		return element('div', {className:'readable-background padding margin-bottom'},
			element('h3', {className:'padding'}, title),
			element('h5', {className:'padding input-description margin-bottom'}, description),
			...children);
	}
	function field(label, input) {
		return element('label', {}, element('h5', {className:'input-description'}, label), input);
	}
	function button(text, onclick) {
		return element('button', {className:'input', onclick:onclick}, text);
	}
	function fillSelect(select, options, value) {
		select.replaceChildren(...options.map(item => new Option(item.name, item.value)));
		select.value = value;
	}

	//UI
	function buildUI(container) {
		const sizes = [
			{key:'ui.scale', title:'Interface scale', description:'Scales everything together: text, buttons, and spacing. Automatic is compact on computers and full size on phones.', min:0.5, max:1.5},
			{key:'ui.textScale', title:'Text size', description:'Scales only the text, on top of the interface scale.', min:0.7, max:1.6},
			{key:'ui.previewScale', title:'Card preview size', description:'The size of the card in the Card Creator. 100% fits the whole card on your screen.', min:0.4, max:1.5},
			{key:'ui.pickerScale', title:'Frame thumbnail size', description:'The size of the frame and mask choices in the Card Creator.', min:0.5, max:2.5}
		];
		sizes.forEach(size => container.append(panel(size.title, size.description, sizeSlider(size))));
		container.append(element('div', {className:'readable-background padding'}, button('Reset All Sizes', () => {
			sizes.forEach(size => Settings.reset(size.key));
			container.replaceChildren();
			buildUI(container);
		})));
	}
	function sizeSlider({key, title, min, max}) {
		const slider = element('input', {type:'range', className:'input', min:min, max:max, step:0.01, ariaLabel:title});
		const label = element('h4', {className:'center'});
		function showLabel() {label.textContent = Math.round(slider.value * 100) + '%';}
		function showCurrent() {
			slider.value = getComputedStyle(document.documentElement).getPropertyValue(Settings.definitions[key].css);
			showLabel();
		}
		slider.oninput = showLabel;
		//applied on release, because resizing the page would move the slider out from under the mouse
		slider.onchange = () => {Settings.set(key, Number(slider.value));};
		showCurrent();
		return element('div', {className:'settings-slider padding'}, slider, label, button('Reset', () => {
			Settings.reset(key);
			showCurrent();
		}));
	}

	//DEFAULTS
	function buildDefaults(container) {
		container.append(buildDefaultFrame(), buildDefaultSymbols());
	}
	function buildDefaultFrame() {
		const groupSelect = element('select', {id:'settings-frame-group', className:'input'});
		const packSelect = element('select', {id:'settings-frame-pack', className:'input'});
		const preview = element('div', {id:'settings-frame-preview', className:'settings-frame-preview'});
		const list = element('div', {id:'settings-frame-layers', className:'frame-list margin-bottom'});
		const margins = element('h5', {className:'input-description margin-top', hidden:true}, 'Includes the print margins that were saved from the Card Creator. Choosing another group or pack removes them.');
		const status = element('h5', {className:'settings-warning margin-top'});
		var latest = 0; //so that a slow response can't overwrite a newer choice

		function show() {
			const request = ++latest;
			const saved = Settings.get('defaults.frame');
			margins.hidden = !saved.marginPack;
			const autoFrame = localStorage.getItem('autoFrame');
			status.textContent = autoFrame && autoFrame != 'false' ? 'Note: "Automatically update frame" is turned on in the Card Creator. It will replace these frame images as soon as you edit the card\'s text.' : '';
			list.replaceChildren(...(saved.layers.length ? saved.layers.map(layerRow) : [element('h5', {className:'padding input-description'}, 'None: new cards start blank')]));
			showStyle(saved, request);
			showPreview(saved.layers, request);
		}
		async function showStyle(saved, request) {
			try {
				const [groups, packs] = await Promise.all([FrameCatalog.groups(), FrameCatalog.startingPacks(saved.group)]);
				if (request != latest) {return;}
				//margins can only be added to another frame
				fillSelect(groupSelect, groups.filter(group => group.value != 'Margin'), saved.group);
				//packs that are only available through the frame search aren't listed in any group
				const listed = packs.some(item => item.value == saved.pack);
				fillSelect(packSelect, listed ? packs : [{value:saved.pack, name:saved.pack}, ...packs], saved.pack);
			} catch (error) {
				console.error(error);
				if (request == latest) {status.textContent = 'The list of frames could not be loaded. Please reset the default frame, or reload the page.';}
			}
		}
		async function showPreview(layers, request) {
			const picture = layers.length ? await FrameCatalog.drawPreview(layers) : element('p', {}, 'Blank');
			if (request == latest) {preview.replaceChildren(picture);}
		}
		function change(values) {
			Settings.set('defaults.frame', {...Settings.get('defaults.frame'), ...values});
			show();
		}
		function layerRow(layer, index, layers) {
			const thumbnail = element('img', {alt:''});
			thumbnail.onerror = () => {
				thumbnail.onerror = null;
				thumbnail.src = layer.src;
			};
			thumbnail.src = layer.noThumb || layer.src.includes('/img/black.png') ? layer.src : layer.src.replace('.png', 'Thumb.png').replace('.svg', 'Thumb.png');
			const name = [layer.name, ...layer.masks.map(mask => mask.name)].join(', ');
			function move(distance) {
				const reordered = layers.slice();
				reordered.splice(index + distance, 0, ...reordered.splice(index, 1));
				change({layers:reordered});
			}
			const action = (text, label, onclick, disabled = false) => element('button', {className:'input', title:label, ariaLabel:label + ': ' + name, disabled:disabled, onclick:onclick}, text);
			return element('div', {className:'settings-layer'},
				thumbnail,
				element('h5', {}, name),
				action('\u2191', 'Move up', () => move(-1), index == 0),
				action('\u2193', 'Move down', () => move(1), index == layers.length - 1),
				action('X', 'Remove', () => change({layers:layers.filter(other => other != layer)})));
		}
		groupSelect.onchange = async () => {
			const request = ++latest;
			const group = groupSelect.value;
			try {
				const pack = (await FrameCatalog.startingPacks(group))[0].value;
				if (request == latest) {change({group:group, pack:pack, marginPack:null});}
			} catch (error) {
				console.error(error);
				status.textContent = 'That frame group could not be loaded.';
			}
		};
		packSelect.onchange = () => change({group:groupSelect.value, pack:packSelect.value, marginPack:null});
		//keeps up with frames that are saved from a Card Creator in another tab
		window.addEventListener('storage', function update() {
			if (preview.isConnected) {
				show();
			} else {
				window.removeEventListener('storage', update);
			}
		});
		show();
		return panel('Default frame', 'What you see when you open the Card Creator or start a new card. "Save as Default Frame" in the Card Creator\'s Frame tab fills this in with the card you\'re working on.',
			element('div', {className:'settings-preview settings-preview-large padding'},
				preview,
				element('div', {},
					element('h4', {className:'margin-bottom'}, 'Frame style'),
					element('h5', {className:'input-description margin-bottom'}, 'Sets where the text, art, and set symbol go.'),
					element('div', {className:'input-grid margin-bottom'}, field('Frame group', groupSelect), field('Frame pack', packSelect)),
					margins,
					element('h4', {className:'margin-bottom margin-top'}, 'Frame images'),
					element('h5', {className:'input-description margin-bottom'}, 'The pieces that make up the frame. Pieces higher in the list are drawn on top.'),
					list,
					buildLayerPicker(added => change({layers:[...added, ...Settings.get('defaults.frame').layers]})),
					element('div', {className:'input-grid margin-top'},
						button('Remove All Frame Images', () => change({layers:[]})),
						button('Reset to Standard Frame', () => {
							Settings.reset('defaults.frame');
							show();
						})),
					status)));
	}
	//Choose any frame image, including add-ons like legend crowns. onAdd is given the layers to add
	function buildLayerPicker(onAdd) {
		const [groupSelect, packSelect, frameSelect, maskSelect, areaSelect] = ['group', 'pack', 'frame', 'mask', 'area'].map(name => element('select', {id:'settings-add-' + name, className:'input'}));
		const status = element('h5', {className:'settings-warning'});
		const areas = [
			{name:'Whole card', value:''},
			{name:'Right Half', value:'/img/frames/maskRightHalf.png'},
			{name:'Left Half', value:'/img/frames/maskLeftHalf.png'},
			{name:'Middle Third', value:'/img/frames/maskMiddleThird.png'}
		];
		var frames = [];
		var latest = 0;
		const add = button('Add Frame Image', () => {
			const frame = frames[frameSelect.value];
			const masks = maskSelect.value === '' ? [] : [frame.masks[maskSelect.value]];
			if (areaSelect.value) {masks.push({src:areaSelect.value, name:areaSelect.selectedOptions[0].text});}
			onAdd(FrameCatalog.layersOf(frames, Number(frameSelect.value), masks));
		});
		//each choice decides what the next menu contains
		async function update(load) {
			const request = ++latest;
			add.disabled = true;
			status.textContent = '';
			try {
				await load(() => request == latest);
				if (request == latest) {add.disabled = false;}
			} catch (error) {
				console.error(error);
				if (request == latest) {status.textContent = 'Those frames could not be loaded.';}
			}
		}
		async function showPacks(isLatest) {
			const packs = await FrameCatalog.packs(groupSelect.value);
			if (!isLatest()) {return;}
			fillSelect(packSelect, packs, packs[0].value);
			await showFrames(isLatest);
		}
		async function showFrames(isLatest) {
			const pack = await FrameCatalog.pack(packSelect.value);
			if (!isLatest()) {return;}
			frames = pack.frames;
			fillSelect(frameSelect, frames.map((frame, index) => ({name:frame.name, value:index})), 0);
			showMasks();
		}
		function showMasks() {
			const frame = frames[frameSelect.value];
			const masks = (frame.masks || []).map((mask, index) => ({name:mask.name, value:index}));
			if (!frame.noDefaultMask || !masks.length) {masks.unshift({name:'No Mask', value:''});}
			fillSelect(maskSelect, masks, masks[0].value);
		}
		groupSelect.onchange = () => update(showPacks);
		packSelect.onchange = () => update(showFrames);
		frameSelect.onchange = showMasks;
		fillSelect(areaSelect, areas, '');
		update(async isLatest => {
			const groups = await FrameCatalog.groups();
			fillSelect(groupSelect, groups, groups[0].value);
			await showPacks(isLatest);
		});
		return element('div', {},
			element('div', {className:'input-grid margin-bottom'}, field('Add from group', groupSelect), field('Pack', packSelect), field('Frame image', frameSelect), field('Mask', maskSelect), field('Area', areaSelect)),
			add,
			status);
	}
	function buildDefaultSymbols() {
		const rows = element('div');
		function showRows() {rows.replaceChildren(...setSymbolRarities.map(symbolRow));}
		showRows();
		const code = element('input', {id:'settings-symbol-code-all', type:'text', className:'input', placeholder:'Set Code'});
		function useForAll() {
			if (!code.value.trim()) {return;}
			const symbols = Settings.get('defaults.setSymbols');
			setSymbolRarities.forEach(rarity => {
				symbols[rarity.key] = {...symbols[rarity.key], code:code.value.trim().toLowerCase(), src:null};
			});
			Settings.set('defaults.setSymbols', symbols);
			showRows();
		}
		const locked = localStorage.getItem('lockSetSymbolCode') || localStorage.getItem('lockSetSymbolURL');
		return panel('Default set symbols', 'When you change a card\'s rarity (in the Collector or Set Symbol tab), its set symbol changes to the one chosen here. Rarities without a default leave the symbol alone, and entering a set code on a card always takes priority. Leave X, Y, or Scale empty to fit the symbol to whichever frame you\'re using.',
			element('h5', {className:'settings-warning padding', hidden:!locked}, 'Note: the set symbol is locked in the Card Creator, so these defaults won\'t be used until you unlock it in the Set Symbol tab.'),
			element('div', {className:'padding input-grid margin-bottom'}, code, button('Use This Set for Every Rarity', useForAll)),
			rows);
	}
	function symbolRow(rarity) {
		const preview = element('div', {className:'settings-preview-image'});
		const status = element('h5', {className:'settings-warning'});
		const id = 'settings-symbol-' + rarity.key + '-';
		const code = element('input', {id:id + 'code', type:'text', className:'input', placeholder:'Set Code'});
		const src = element('input', {id:id + 'src', type:'text', className:'input', placeholder:'Image URL, or a file in local_art'});
		const upload = element('input', {id:id + 'upload', type:'file', className:'input', accept:'.png, .svg, .jpg, .jpeg, .bmp'});
		const numbers = [['x', 'X'], ['y', 'Y'], ['zoom', 'Scale (%)']].map(([key, name]) => ({key, name, input:element('input', {id:id + key, type:'number', className:'input', placeholder:'Automatic', step:key == 'zoom' ? 0.1 : 1})}));

		function change(values) {
			const symbols = Settings.get('defaults.setSymbols');
			symbols[rarity.key] = {...symbols[rarity.key], ...values};
			Settings.set('defaults.setSymbols', symbols);
			show();
		}
		function show() {
			const saved = Settings.get('defaults.setSymbols')[rarity.key] || {};
			const symbol = defaultSetSymbol(rarity.key);
			const uploaded = (saved.src || '').startsWith('data:');
			code.value = saved.code || '';
			src.value = uploaded ? '' : saved.src || '';
			src.placeholder = uploaded ? 'Using an uploaded image' : 'Image URL, or a file in local_art';
			numbers.forEach(({key, input}) => {input.value = saved[key] ?? '';});
			status.textContent = !symbol && numbers.some(({key}) => saved[key] != null) ? 'Choose a set code or an image to use this position.' : '';
			preview.replaceChildren(element('p', {}, 'None'));
			if (symbol) {
				const image = element('img', {crossOrigin:'anonymous', alt:rarity.name + ' set symbol'});
				var fallback = symbol.code ? setSymbolFallbackURL(symbol.code, rarity.key) : null;
				image.onerror = () => {
					if (!image.isConnected) {return;}
					if (fallback) {
						image.src = fallback;
						fallback = null;
						return;
					}
					preview.replaceChildren(element('p', {}, 'Not found'));
					status.textContent = 'This symbol could not be loaded. Please check the set code or image.';
				};
				preview.replaceChildren(image);
				image.src = symbol.src;
			}
		}
		code.onchange = () => change({code:code.value.trim().toLowerCase() || null, src:null});
		src.onchange = () => change({src:src.value.trim() || null, code:null});
		upload.onchange = () => {
			if (!upload.files[0]) {return;}
			const reader = new FileReader();
			reader.onload = () => {
				change({src:reader.result, code:null});
				upload.value = '';
			};
			reader.readAsDataURL(upload.files[0]);
		};
		numbers.forEach(({key, input}) => {
			input.onchange = () => {
				const value = input.value === '' ? null : Number(input.value);
				change({[key]:key == 'zoom' && value <= 0 ? null : value});
			};
		});
		show();
		return element('div', {className:'padding margin-bottom'},
			element('h4', {className:'margin-bottom'}, rarity.name),
			element('div', {className:'settings-preview'},
				preview,
				element('div', {},
					element('div', {className:'input-grid margin-bottom'}, field('Set code', code), field('Or an image', src), field('Or upload one', upload)),
					element('div', {className:'input-grid margin-bottom'}, ...numbers.map(({name, input}) => field(name, input))),
					button('Clear ' + rarity.name + ' Default', () => {
						const symbols = Settings.get('defaults.setSymbols');
						delete symbols[rarity.key];
						Settings.set('defaults.setSymbols', symbols);
						show();
					}),
					status)));
	}

	//BUILD THE PAGE
	const tabs = document.querySelector('#settings-tabs');
	const container = document.querySelector('#settings-sections');
	if (!tabs || !container) {return;} //the user left before this script loaded
	sections.forEach((section, index) => {
		const content = element('div', {id:'settings-section-' + section.id, className:index == 0 ? '' : 'hidden'});
		const tab = element('h3', {className:'selectable readable-background' + (index == 0 ? ' selected' : '')}, section.title);
		tab.onclick = () => {
			Array.from(tabs.children).forEach(other => other.classList.toggle('selected', other == tab));
			Array.from(container.children).forEach(other => other.classList.toggle('hidden', other != content));
		};
		tabs.append(tab);
		container.append(content);
		section.build(content);
	});
})();

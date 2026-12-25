//FRAME CATALOG
//Looks up which frame groups, packs, and images exist without loading them into the Card Creator.
//The group/pack scripts stay the only place frames are listed: this runs them against a stand-in page and collects what they define.
window.FrameCatalog = window.FrameCatalog || (function() {
	const cache = {};
	const builtIns = {Math, JSON, Object, Array, String, Number, Boolean, Date, Map, Set, Promise, parseInt, parseFloat, isNaN, console, undefined};

	function cached(key, load) {
		if (!cache[key]) {
			cache[key] = load();
			cache[key].catch(() => delete cache[key]);
		}
		return cache[key];
	}
	async function fetchText(path) {
		const response = await fetch(path);
		if (!response.ok) {throw new Error(path + ' could not be loaded (' + response.status + ')');}
		return response.text();
	}
	//Runs a frame script. Every name it uses that isn't provided is an inert placeholder, so it can't affect the real page
	function run(script, provided) {
		const inert = new Proxy(function() {}, {
			get: (target, key) => key == Symbol.toPrimitive ? () => '' : key == Symbol.iterator ? [][Symbol.iterator] : inert,
			set: () => true,
			apply: () => inert,
			construct: () => inert
		});
		const scope = new Proxy({...builtIns, ...provided}, {
			has: () => true,
			get: (target, key) => key == Symbol.unscopables ? undefined : key in target ? target[key] : inert
		});
		new Function('scope', 'with (scope) {' + script + '\n}')(scope);
		return scope;
	}

	//[{value, name}] - read from the Card Creator's own drop-down
	function groups() {
		return cached('groups', async () => {
			const creator = new DOMParser().parseFromString(await fetchText('/creator/index.html'), 'text/html');
			return Array.from(creator.querySelectorAll('#selectFrameGroup option:not([disabled])')).map(option => ({value:option.value, name:option.textContent}));
		});
	}
	//[{value, name}]
	function packs(group) {
		return cached('group ' + group, async () => {
			var found = [];
			run(await fetchText('/js/frames/group' + group + '.js'), {loadFramePacks: options => {found = options;}});
			return found.filter(item => item.value != 'disabled').map(item => ({value:item.value, name:item.name}));
		});
	}
	//{frames, hasVersion} - packs without a version (legend crowns, holo stamps, margins...) are add-ons, and can't set up a card by themselves
	function pack(name) {
		return cached('pack ' + name, async () => {
			const button = {};
			const page = {querySelector: selector => selector == '#loadFrameVersion' ? button : {}, createElement: () => ({})};
			const scope = run(await fetchText('/js/frames/pack' + name + '.js'), {document:page, card:{text:{}}, availableFrames:[], loadMarginVersion:null});
			return {frames:scope.availableFrames, hasVersion:!button.disabled && Boolean(button.onclick)};
		});
	}
	//The packs in a group that can be used to start a card
	async function startingPacks(group) {
		const all = await packs(group);
		const usable = await Promise.all(all.map(item => pack(item.value).then(details => details.hasVersion, () => false)));
		return all.filter((item, index) => usable[index]);
	}
	//Which group a pack is listed in, or null (some packs can only be found by searching)
	async function groupOf(packName) {
		for (const group of await groups()) {
			if ((await packs(group.value)).some(item => item.value == packName)) {return group.value;}
		}
		return null;
	}
	//The images that "Add Frame to Card" would place, topmost first. masks: which part of the card to cover (none for all of it)
	function layersOf(frames, index, masks = []) {
		const frame = JSON.parse(JSON.stringify(frames[index]));
		frame.masks = JSON.parse(JSON.stringify(masks));
		const layers = [frame];
		if (!masks.length) {
			[].concat(frame.complementary ?? []).forEach(other => layers.splice(1, 0, ...layersOf(frames, other)));
		}
		return layers;
	}
	function loadImage(src) {
		return cached('image ' + src, () => new Promise((resolve, reject) => {
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Error(src + ' could not be loaded'));
			image.src = src;
		}));
	}
	//Draws a small picture of the assembled layers. This is a simplified drawFrames() that doesn't need a card
	async function drawPreview(layers, width = 500) {
		const loaded = (await Promise.all(layers.map(async layer => {
			try {
				return {layer, image:await loadImage(layer.src), masks:await Promise.all(layer.masks.map(mask => loadImage(mask.src)))};
			} catch (error) {
				console.warn(error);
				return null;
			}
		}))).filter(item => item);
		//a frame that covers the whole card shows whether the card is portrait or landscape
		const full = loaded.find(item => !item.layer.bounds && item.image.width > 100);
		const landscape = full && full.image.width > full.image.height;
		const newCanvas = () => Object.assign(document.createElement('canvas'), {width:width, height:Math.round(landscape ? width * 5 / 7 : width * 7 / 5)});
		const canvas = newCanvas();
		const context = canvas.getContext('2d');
		loaded.reverse().forEach(({layer, image, masks}) => {
			const piece = newCanvas();
			const pieceContext = piece.getContext('2d');
			const draw = (target, source, x, y, w, h) => target.drawImage(source, x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height);
			const {x = 0, y = 0, width:w = 1, height:h = 1} = layer.bounds || {};
			const {x:ogX = 0, y:ogY = 0, width:ogW = 1, height:ogH = 1} = layer.ogBounds || layer.bounds || {};
			pieceContext.fillRect(0, 0, canvas.width, canvas.height);
			pieceContext.globalCompositeOperation = 'source-in';
			//masks cover the whole card, and move along with a frame that has been moved or resized
			masks.forEach(mask => draw(pieceContext, mask, x - ogX * w / ogW, y - ogY * h / ogH, w / ogW, h / ogH));
			draw(pieceContext, image, x, y, w, h);
			if (layer.colorOverlayCheck) {
				pieceContext.fillStyle = layer.colorOverlay;
				pieceContext.fillRect(0, 0, canvas.width, canvas.height);
			}
			if ((layer.hslHue || layer.hslSaturation || layer.hslLightness) && window.hsl) {
				window.hsl(piece, layer.hslHue || 0, layer.hslSaturation || 0, layer.hslLightness || 0);
			}
			context.globalAlpha = (layer.opacity ?? 100) / 100;
			context.globalCompositeOperation = layer.erase ? 'destination-out' : layer.preserveAlpha ? 'source-atop' : layer.mode || 'source-over';
			context.drawImage(piece, 0, 0);
		});
		return canvas;
	}
	return {groups, packs, pack, startingPacks, groupOf, layersOf, drawPreview};
})();

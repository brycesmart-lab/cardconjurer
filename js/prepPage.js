//PRINT & PUBLISH PAGE
//Prepares a folder of finished card images: print files with a bleed edge, and thumbnails for publishing online.
//Everything happens in the browser, which reads the folder and writes the results to new folders inside of it.
//This runs every time the page is opened, so everything stays inside of a function to avoid declaring things twice.
(function() {
	const cardInches = [2.5, 3.5];
	const extensions = /\.(png|jpe?g|webp|bmp|avif|tiff?)$/i;
	const find = id => document.querySelector('#prep-' + id);
	const controls = {
		print: find('print'), bleed: find('bleed'),
		thumbs: find('thumbs'), size: find('size'), radius: find('radius')
	};
	const chooseButton = find('choose'), startButton = find('start'), dropArea = find('drop'), folderLabel = find('folder');
	const progress = find('progress'), status = find('status'), results = find('results');
	const previews = {print:find('print-preview'), thumbs:find('thumbs-preview')};
	var folder = null, files = [], sample = null, busy = false, latest = 0;

	//IMAGES
	//The bleed edge that an image already has, in pixels: {x, y}
	//Cards are 5:7, and a bleed edge changes that ratio by an amount that reveals its size
	function existingBleed(width, height) {
		const short = Math.min(width, height), long = Math.max(width, height);
		var acrossShort = 0, acrossLong = 0;
		//The Card Creator's own print margins aren't quite the same on every side
		const creatorShort = 1 + 2 * 0.044, creatorLong = 1 + 2 / 35;
		if (Math.abs(short / long - (5 * creatorShort) / (7 * creatorLong)) < 0.0005) {
			acrossShort = Math.round(short / creatorShort * 0.044);
			acrossLong = Math.round(long / creatorLong / 35);
		} else {
			const bleed = (7 * short - 5 * long) / 4;
			const share = bleed / (short - 2 * bleed);
			//less is a slightly different card size (such as 63 x 88 mm), and more isn't a card with a bleed edge
			if (share > 0.012 && share < 0.12) {
				acrossShort = acrossLong = Math.round(bleed);
			}
		}
		return width <= height ? {x:acrossShort, y:acrossLong} : {x:acrossLong, y:acrossShort};
	}
	function pixelsPerInch(width, height) {
		return Math.min(width, height) / cardInches[0];
	}
	function newCanvas(width, height) {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		return canvas;
	}
	function drawPrint(image, {bleed}) {
		const edge = Math.round(bleed * pixelsPerInch(image.width, image.height));
		const canvas = newCanvas(image.width + 2 * edge, image.height + 2 * edge);
		const context = canvas.getContext('2d');
		context.fillStyle = 'black'; //also fills in transparent corners
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(image, edge, edge);
		return canvas;
	}
	function drawThumbnail(image, {size, radius}) {
		const trim = existingBleed(image.width, image.height);
		const width = image.width - 2 * trim.x, height = image.height - 2 * trim.y;
		const scale = size / Math.max(width, height);
		const w = Math.round(width * scale), h = Math.round(height * scale);
		const x = Math.floor((size - w) / 2), y = Math.floor((size - h) / 2);
		const canvas = newCanvas(size, size);
		const context = canvas.getContext('2d');
		context.imageSmoothingQuality = 'high';
		context.beginPath();
		context.roundRect(x, y, w, h, radius);
		context.clip();
		context.drawImage(image, trim.x, trim.y, width, height, x, y, w, h);
		return canvas;
	}
	async function open(file) {
		try {
			return await createImageBitmap(file);
		} catch (error) {
			throw new Error(/\.tiff?$/i.test(file.name) ? 'browsers can\'t open TIFF images. Save it as a PNG first' : 'the image could not be opened');
		}
	}
	function toBlob(canvas, type) {
		return new Promise((resolve, reject) => {
			canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('the image is too large')), type, 0.95);
		});
	}

	//OPTIONS
	function readOptions() {
		const options = {};
		for (const [key, input] of Object.entries(controls)) {
			options[key] = input.type == 'checkbox' ? input.checked : input.valueAsNumber;
		}
		return options;
	}
	function showOptions() {
		const saved = {...Settings.definitions['prep.options'].default, ...Settings.get('prep.options')};
		for (const [key, input] of Object.entries(controls)) {
			if (input.type == 'checkbox') {
				input.checked = saved[key];
			} else {
				input.value = saved[key];
			}
		}
	}
	function changeOptions(event) {
		const input = event.target;
		if (input.type == 'number') {
			//an empty or impossible number goes back to the nearest one that works
			const fallback = Object.keys(controls).find(key => controls[key] == input);
			const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : Settings.definitions['prep.options'].default[fallback];
			const limited = Math.min(Math.max(value, Number(input.min)), Number(input.max));
			input.value = input == controls.bleed ? limited : Math.round(limited);
		}
		Settings.set('prep.options', readOptions());
		showPreviews();
		updateStart();
	}
	function updateStart() {
		startButton.disabled = busy || !files.length || !(controls.print.checked || controls.thumbs.checked);
		chooseButton.disabled = busy || !window.showDirectoryPicker;
		Object.values(controls).forEach(input => {input.disabled = busy;});
	}
	function showPreviews() {
		if (!sample) {return;}
		const options = readOptions();
		const trim = existingBleed(sample.width, sample.height);
		show('print', trim.x ? drawPrint(sample, {bleed:0}) : drawPrint(sample, options));
		show('thumbs', drawThumbnail(sample, options));
	}
	function show(name, content) {
		previews[name].replaceWith(content);
		previews[name] = content;
	}
	function clearPreviews() {
		sample?.close();
		sample = null;
		for (const name in previews) {
			show(name, Object.assign(document.createElement('p'), {textContent:'Preview'}));
		}
	}

	//FOLDER
	async function useFolder(handle) {
		const request = ++latest;
		const found = [];
		try {
			for await (const entry of handle.values()) {
				if (entry.kind == 'file' && extensions.test(entry.name)) {found.push(entry);}
			}
		} catch (error) {
			console.error(error);
			if (request == latest) {notify('That folder could not be read. Please try choosing it again.', 5);}
			return;
		}
		if (request != latest || busy) {return;}
		found.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric:true}));
		folder = handle;
		files = found;
		folderLabel.textContent = handle.name + ': ' + (files.length ? count(files.length, 'image') : 'no images found. Images in subfolders aren\'t included');
		status.textContent = '';
		results.replaceChildren();
		progress.style.width = 0;
		clearPreviews();
		updateStart();
		for (const file of files) {
			const image = await file.getFile().then(open).catch(() => null);
			if (request != latest) {
				image?.close();
				return;
			}
			if (image) {
				sample = image;
				showPreviews();
				return;
			}
		}
	}
	async function chooseFolder() {
		try {
			await useFolder(await window.showDirectoryPicker({id:'card-images', mode:'readwrite'}));
		} catch (error) {
			if (error.name != 'AbortError') { //the user closed the window
				console.error(error);
				notify('That folder could not be opened. Please try another one.', 5);
			}
		}
	}
	async function dropFolder(event) {
		event.preventDefault();
		dropArea.classList.remove('hover');
		if (busy) {return;}
		const item = [...event.dataTransfer.items].find(item => item.kind == 'file');
		const handle = await item?.getAsFileSystemHandle?.();
		if (handle?.kind == 'directory') {
			useFolder(handle);
		} else {
			notify('Please drop a folder, rather than single images.', 5);
		}
	}

	//PROCESSING
	function count(number, noun) {
		return number + ' ' + noun + (number == 1 ? '' : 's');
	}
	//Two images can only differ in their extension, so make sure that one doesn't replace the other
	function outputName(name, extension, taken) {
		const dot = name.lastIndexOf('.');
		const base = name.slice(0, dot);
		var result = base + extension, number = 2;
		while (taken.has(result.toLowerCase())) {
			result = base + ' (' + number + ')' + extension;
			number ++;
		}
		taken.add(result.toLowerCase());
		return result;
	}
	async function write(directory, name, blob) {
		const handle = await directory.getFileHandle(name, {create:true});
		const stream = await handle.createWritable();
		try {
			await stream.write(blob);
		} catch (error) {
			await stream.abort().catch(() => {});
			throw error;
		}
		await stream.close();
	}
	function addResult(name, message, failed = false) {
		const line = document.createElement('p');
		line.className = 'padding file-path' + (failed ? ' settings-warning' : '');
		line.textContent = (failed ? '\u2717 ' : '\u2713 ') + name + ': ' + message;
		results.append(line);
		results.scrollTop = results.scrollHeight;
	}
	async function makePrint(output, file, image, options) {
		const existing = existingBleed(image.width, image.height);
		if (existing.x) {
			await write(output.directory, outputName(file.name, file.name.slice(file.name.lastIndexOf('.')), output.taken), file);
			const inches = existing.x / pixelsPerInch(image.width - 2 * existing.x, image.height - 2 * existing.y);
			return 'already has a ' + inches.toFixed(2) + ' inch bleed edge, copied unchanged';
		}
		const isJPEG = /\.jpe?g$/i.test(file.name);
		const canvas = drawPrint(image, options);
		const blob = await toBlob(canvas, isJPEG ? 'image/jpeg' : 'image/png');
		await write(output.directory, outputName(file.name, isJPEG ? file.name.slice(file.name.lastIndexOf('.')) : '.png', output.taken), blob);
		return 'print file ' + canvas.width + ' x ' + canvas.height;
	}
	async function makeThumbnail(output, file, image, options) {
		const blob = await toBlob(drawThumbnail(image, options), 'image/png');
		await write(output.directory, outputName(file.name, '.png', output.taken), blob);
		return 'thumbnail ' + options.size + ' x ' + options.size;
	}
	async function start() {
		const options = readOptions();
		busy = true;
		updateStart();
		results.replaceChildren();
		progress.style.width = 0;
		try {
			//dropped folders are read-only until the user agrees
			if (await folder.requestPermission?.({mode:'readwrite'}) == 'denied') {
				throw new Error('Card Conjurer needs your permission to save files in this folder.');
			}
			const outputs = [];
			if (options.print) {outputs.push({name:folder.name + '_bleed', make:makePrint});}
			if (options.thumbs) {outputs.push({name:folder.name + '_thumbs', make:makeThumbnail});}
			for (const output of outputs) {
				output.directory = await folder.getDirectoryHandle(output.name, {create:true});
				output.taken = new Set();
			}
			var failures = 0;
			for (const [index, handle] of files.entries()) {
				status.textContent = 'Preparing ' + (index + 1) + ' of ' + files.length + '...';
				try {
					const file = await handle.getFile();
					const image = await open(file);
					try {
						const messages = [];
						for (const output of outputs) {messages.push(await output.make(output, file, image, options));}
						addResult(handle.name, messages.join('; '));
					} finally {
						image.close();
					}
				} catch (error) {
					console.error(error);
					failures ++;
					addResult(handle.name, error.message, true);
				}
				progress.style.width = (index + 1) / files.length * 100 + '%';
			}
			status.textContent = 'Done: ' + count(files.length - failures, 'image') + ' prepared' + (failures ? ', ' + failures + ' failed' : '')
				+ '. Saved inside of "' + folder.name + '", in ' + outputs.map(output => '"' + output.name + '"').join(' and ') + '.';
		} catch (error) {
			console.error(error);
			status.textContent = 'The images could not be prepared. ' + error.message;
		} finally {
			busy = false;
			updateStart();
		}
	}

	showOptions();
	Object.values(controls).forEach(input => {input.onchange = changeOptions;});
	chooseButton.onclick = chooseFolder;
	startButton.onclick = start;
	if (window.showDirectoryPicker) {
		dropArea.ondragover = event => {
			event.preventDefault();
			dropArea.classList.add('hover');
		};
		dropArea.ondragleave = () => dropArea.classList.remove('hover');
		dropArea.ondrop = dropFolder;
	} else {
		folderLabel.textContent = 'This browser can\'t save to folders. Please open Card Conjurer in Microsoft Edge or Google Chrome, at an address that starts with localhost, to use this page.';
	}
	updateStart();
})();

"use strict";
const slides = figma.editorType === 'slides';
figma.showUI(__html__, { width: 382, height: 728, themeColors: true });
let job = null;
let previous = null;
function activeSlide(page) {
    const selected = page.selection;
    if (selected.length === 1 && selected[0].type === 'SLIDE')
        return selected[0];
    return page.focusedSlide || null;
}
function insert(j) {
    const { page, slide, width, height, items } = j;
    if (page !== figma.currentPage || (slides && (!slide || slide.removed || activeSlide(page) !== slide)))
        throw Error('Return to the original slide or page and try again.');
    const created = [];
    try {
        const parentNode = figma.createFrame();
        created.push(parentNode);
        if (slide)
            slide.appendChild(parentNode);
        parentNode.name = 'Stickers (' + items.length + ')';
        parentNode.resize(width, height);
        parentNode.fills = [];
        parentNode.clipsContent = false;
        if (slide) {
            parentNode.x = 0;
            parentNode.y = 0;
        }
        else {
            const c = figma.viewport.center;
            const last = previous && !previous.removed && previous.parent === page ? previous : null;
            parentNode.x = last ? last.x + last.width + 80 : Math.round(c.x - width / 2);
            parentNode.y = last ? last.y : Math.round(c.y - height / 2);
        }
        const layers = [];
        for (const tile of items) {
            const dot = figma.createRectangle();
            created.push(dot);
            parentNode.appendChild(dot);
            dot.name = 'Dot ' + (layers.length + 1) + ' · ' + tile.color;
            dot.resize(tile.size, tile.size);
            dot.x = tile.x;
            dot.y = tile.y;
            dot.opacity = j.alpha;
            dot.fills = [{ type: 'IMAGE', imageHash: tile.hash, scaleMode: 'FILL' }];
            saveFinish(dot, tile.finish);
            layers.push(dot);
        }
        page.selection = [parentNode];
        if (!slide) {
            previous = parentNode;
            figma.viewport.scrollAndZoomIntoView([parentNode]);
        }
        figma.commitUndo();
    }
    catch (err) {
        for (const node of created.reverse())
            if (!node.removed)
                node.remove();
        throw err;
    }
}
function selectedPattern() {
    var _a;
    const selection = figma.currentPage.selection;
    const group = selection[0];
    if (!slides || selection.length !== 1 || !group || group.type !== 'GROUP' || ((_a = group.parent) === null || _a === void 0 ? void 0 : _a.type) !== 'SLIDE' ||
        group.locked || group.rotation !== 0 || !/^Stickers [(][0-9]+[)]$/.test(group.name) ||
        !group.children.every(n => n.type === 'RECTANGLE' && n.name.startsWith('Dot ')))
        return null;
    return { group, slide: group.parent };
}
function fitPattern() {
    const selected = selectedPattern();
    if (!selected)
        throw Error('Select an original sticker group on a slide.');
    const { group, slide } = selected;
    const { x, y } = group;
    const order = slide.children.indexOf(group);
    const frame = figma.createFrame();
    try {
        slide.insertChild(order, frame);
        frame.resize(slide.width, slide.height);
        frame.x = 0;
        frame.y = 0;
        frame.name = group.name;
        frame.fills = [];
        frame.clipsContent = false;
        frame.appendChild(group);
        group.x = x;
        group.y = y;
        figma.ungroup(group);
    }
    catch (err) {
        if (!group.removed && group.parent === frame) {
            slide.insertChild(order, group);
            group.x = x;
            group.y = y;
        }
        if (!frame.children.length)
            frame.remove();
        throw err;
    }
    figma.currentPage.selection = [frame];
    figma.commitUndo();
}
function validFinish(f) {
    return f && /^#[0-9a-f]{6}$/i.test(f.color) && Number.isInteger(f.base) && f.base >= 40 && f.base <= 250 &&
        [f.grain, f.shadow, f.variation].every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
        Number.isFinite(f.direction) && f.direction >= 0 && f.direction <= 2 * Math.PI &&
        [f.seed, f.lightSeed].every(n => Number.isInteger(n) && n >= 0 && n <= 4294967295);
}
function stickerSize(finish, diameter) {
    if (!validFinish(finish) || !Number.isInteger(diameter) || diameter < 40 || diameter > 1920)
        throw Error('Choose a diameter from 40 to 1920 px.');
    // The image includes a transparent margin for the shadow.
    return diameter * (finish.base + 20) / finish.base;
}
function makeImage(png) {
    if (!png || !png.length || png.length > 4096 * 4096 * 4 + 65536)
        throw Error('Invalid sticker image.');
    return figma.createImage(png).hash;
}
function saveFinish(dot, finish) {
    dot.setSharedPluginData('idep', 'sticker', JSON.stringify(finish));
}
function selectedSticker() {
    var _a;
    const selection = figma.currentPage.selection;
    const dot = selection[0];
    if (selection.length !== 1 || dot.type !== 'RECTANGLE' || dot.locked)
        return null;
    const fills = dot.fills;
    if (fills === figma.mixed || fills.length !== 1 || fills[0].type !== 'IMAGE' || !fills[0].imageHash)
        return null;
    const stored = dot.getSharedPluginData('idep', 'sticker');
    let finish = null;
    if (stored) {
        try {
            finish = JSON.parse(stored);
        }
        catch (_b) {
            return null;
        }
        if (!finish || !validFinish(finish))
            return null;
    }
    // Prior versions stored only the color in the layer name.
    const color = (finish === null || finish === void 0 ? void 0 : finish.color) || ((_a = /^(?:Sticker|Dot \d+) · (#[0-9a-f]{6})$/i.exec(dot.name)) === null || _a === void 0 ? void 0 : _a[1]);
    if (!color)
        return null;
    const diameter = finish ? dot.width * finish.base / (finish.base + 20) : dot.width - 20;
    return { dot, paint: fills[0], info: { id: dot.id, hash: fills[0].imageHash, color, finish, diameter: Math.round(diameter) } };
}
function sendSelection() {
    var _a;
    figma.ui.postMessage({ type: 'selection', selected: ((_a = selectedSticker()) === null || _a === void 0 ? void 0 : _a.info) || null, canFit: !!selectedPattern() });
}
function resizeSticker(id, hash, diameter, finish, png) {
    const selected = selectedSticker();
    if (!selected || selected.info.id !== id || selected.info.hash !== hash || selected.info.color !== finish.color)
        throw Error('Selection changed. Choose a sticker and try again.');
    const { dot, paint } = selected;
    const side = stickerSize(finish, diameter);
    const imageHash = makeImage(png);
    const { width, height, relativeTransform: transform } = dot;
    const [[a, b, x], [c, d, y]] = transform;
    const dx = (width - side) / 2, dy = (height - side) / 2;
    try {
        dot.resizeWithoutConstraints(side, side);
        // Translate in the layer's local axes so even rotated stickers stay centered.
        dot.relativeTransform = [[a, b, x + a * dx + b * dy], [c, d, y + c * dx + d * dy]];
        dot.fills = [Object.assign(Object.assign({}, paint), { imageHash })];
        saveFinish(dot, finish);
    }
    catch (err) {
        dot.resizeWithoutConstraints(width, height);
        dot.relativeTransform = transform;
        dot.fills = [paint];
        throw err;
    }
    figma.commitUndo();
}
function placeSticker(data) {
    const size = stickerSize(data.finish, data.diameter);
    if (!(data.alpha > 0 && data.alpha <= 1))
        throw Error('Check sticker opacity.');
    const page = figma.currentPage;
    const slide = slides ? activeSlide(page) : null;
    if (slides && !slide)
        throw Error('Open a slide first.');
    const target = slide || page;
    const { x, y } = slide ? { x: slide.width / 2, y: slide.height / 2 } : figma.viewport.center;
    const hash = data.hash || makeImage(data.png);
    const dot = figma.createRectangle();
    try {
        target.appendChild(dot);
        dot.resize(size, size);
        dot.x = x - size / 2;
        dot.y = y - size / 2;
        dot.name = 'Sticker · ' + data.finish.color;
        dot.opacity = data.alpha;
        dot.fills = [{ type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }];
        saveFinish(dot, data.finish);
        page.selection = [dot];
        figma.commitUndo();
    }
    catch (err) {
        if (!dot.removed)
            dot.remove();
        throw err;
    }
    return hash;
}
function validSize(width, height) {
    if (width === 1920 && height === 1080)
        return true;
    return !slides && ['1600x1600', '1600x2320', '2320x1600'].includes(width + 'x' + height);
}
function insertCutouts({ width, height, png, color }) {
    if (!validSize(width, height) || !/^#[0-9a-f]{6}$/i.test(color))
        throw Error('Check the frame size and color.');
    const page = figma.currentPage;
    const slide = slides ? activeSlide(page) : null;
    if (slides && !slide)
        throw Error('Open a slide first.');
    const selected = page.selection.length === 1 ? page.selection[0] : null;
    const match = selected && selected.width === width && selected.height === height ? selected : null;
    const hash = makeImage(png);
    const overlay = figma.createRectangle();
    try {
        overlay.name = 'Cutouts · ' + color;
        overlay.resize(width, height);
        overlay.fills = [{ type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }];
        // Insert directly above a full-bleed photo, keeping foreground titles in front.
        const parent = match === null || match === void 0 ? void 0 : match.parent;
        if ((match === null || match === void 0 ? void 0 : match.type) === 'RECTANGLE' && parent && match.rotation === 0 &&
            (slide ? parent === slide && match.x === 0 && match.y === 0 :
                parent.type === 'PAGE' || (parent.type === 'FRAME' && parent.layoutMode === 'NONE'))) {
            parent.insertChild(parent.children.indexOf(match) + 1, overlay);
            overlay.x = match.x;
            overlay.y = match.y;
        }
        else if (slide || (match === null || match === void 0 ? void 0 : match.type) === 'FRAME' && match.layoutMode === 'NONE') {
            const target = slide || match;
            target.appendChild(overlay);
            overlay.x = 0;
            overlay.y = 0;
        }
        else {
            page.appendChild(overlay);
            overlay.x = Math.round(figma.viewport.center.x - width / 2);
            overlay.y = Math.round(figma.viewport.center.y - height / 2);
        }
        if (!slides)
            overlay.exportSettings = [{ format: 'PNG', constraint: { type: 'SCALE', value: 1 }, suffix: '' }];
        page.selection = [overlay];
        figma.commitUndo();
    }
    catch (err) {
        if (!overlay.removed)
            overlay.remove();
        throw err;
    }
}
figma.on('selectionchange', sendSelection);
figma.ui.onmessage = (m) => {
    const request = m.request;
    try {
        if (m.type === 'cutouts') {
            insertCutouts(m);
            figma.ui.postMessage({ request, type: 'cutoutPlaced' });
            return;
        }
        if (m.type === 'resize') {
            resizeSticker(m.id, m.hash, m.diameter, m.finish, m.png);
            figma.ui.postMessage({ request, type: 'resized' });
            sendSelection();
            return;
        }
        if (m.type === 'place') {
            const hash = placeSticker(m.sticker);
            figma.ui.postMessage({ request, type: 'placed', key: m.sticker.key, diameter: m.sticker.diameter, hash });
            return;
        }
        if (m.type === 'ready') {
            figma.ui.postMessage({ request, type: 'mode', slides });
            sendSelection();
            return;
        }
        if (m.type === 'fit') {
            fitPattern();
            figma.ui.postMessage({ request, type: 'done' });
            return;
        }
        if (m.type === 'abort') {
            job = null;
            return;
        }
        if (m.type === 'start') {
            const page = figma.currentPage;
            const slide = slides ? activeSlide(page) : null;
            if (slides && !slide)
                throw Error('Open one slide, then insert the pattern.');
            if (!Number.isInteger(m.count) || m.count < 1 || m.count > 250 || !(m.alpha > 0 && m.alpha <= 1) ||
                !validSize(m.width, m.height))
                throw Error('Check the pattern size, count and opacity.');
            job = { page, slide: slide || null, width: m.width, height: m.height, count: m.count, alpha: m.alpha, items: [] };
        }
        else if (m.type === 'batch') {
            if (!job || !m.items.length || m.items.length > 8 || m.items.length + job.items.length > job.count)
                throw Error('Try inserting the pattern again.');
            for (const t of m.items) {
                if (!(t.size >= 40 && t.size <= 280 && t.x >= -16 && t.x <= job.width && t.y >= -16 && t.y <= job.height) ||
                    !validFinish(t.finish) || t.finish.color !== t.color || t.finish.base + 20 !== t.size || !t.png.length || t.png.length > 1500000)
                    throw Error('Invalid sticker data.');
                const hash = figma.createImage(t.png).hash;
                job.items.push({ x: t.x, y: t.y, size: t.size, hash, color: t.color, finish: t.finish });
            }
            if (job.items.length === job.count) {
                insert(job);
                figma.ui.postMessage({ request, type: 'done', count: job.count });
                job = null;
                return;
            }
        }
        else
            return;
        figma.ui.postMessage({ request, type: 'next' });
    }
    catch (err) {
        job = null;
        figma.ui.postMessage({ request, type: 'error', message: err instanceof Error ? err.message : 'Could not insert stickers.' });
    }
};

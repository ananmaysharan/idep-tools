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
function placeSticker(data) {
    if (!data || !/^#[0-9a-f]{6}$/i.test(data.color) || !Number.isInteger(data.size) || data.size < 60 || data.size > 270 ||
        !(data.alpha > 0 && data.alpha <= 1))
        throw Error('Invalid sticker.');
    const page = figma.currentPage;
    const slide = slides ? activeSlide(page) : null;
    if (slides && !slide)
        throw Error('Open a slide first.');
    const target = slide || page;
    const { x, y } = slide ? { x: slide.width / 2, y: slide.height / 2 } : figma.viewport.center;
    let hash = data.hash;
    if (!hash) {
        if (!data.png || data.png.length > 2000000)
            throw Error('Invalid sticker image.');
        hash = figma.createImage(figma.base64Decode(data.png)).hash;
    }
    const dot = figma.createRectangle();
    try {
        target.appendChild(dot);
        dot.resize(data.size, data.size);
        dot.x = x - data.size / 2;
        dot.y = y - data.size / 2;
        dot.name = 'Sticker · ' + data.color;
        dot.opacity = data.alpha;
        dot.fills = [{ type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }];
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
figma.ui.onmessage = (m) => {
    const request = m.request;
    try {
        if (m.type === 'place') {
            const hash = placeSticker(m.sticker);
            figma.ui.postMessage({ request, type: 'placed', key: m.sticker.key, hash });
            return;
        }
        if (m.type === 'ready') {
            figma.ui.postMessage({ request, type: 'mode', slides, canFit: !!selectedPattern() });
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
                !['1920x1080', '1600x1600', '1600x2320', '2320x1600'].includes(m.width + 'x' + m.height) ||
                (slides && (m.width !== 1920 || m.height !== 1080)))
                throw Error('Check the pattern size, count and opacity.');
            job = { page, slide: slide || null, width: m.width, height: m.height, count: m.count, alpha: m.alpha, items: [] };
        }
        else if (m.type === 'batch') {
            if (!job || !m.items.length || m.items.length > 8 || m.items.length + job.items.length > job.count)
                throw Error('Try inserting the pattern again.');
            for (const t of m.items) {
                if (!(t.size >= 40 && t.size <= 280 && t.x >= -16 && t.x <= job.width && t.y >= -16 && t.y <= job.height) ||
                    !/^#[0-9a-f]{6}$/i.test(t.color) || !t.png.length || t.png.length > 1500000)
                    throw Error('Invalid sticker data.');
                const hash = figma.createImage(t.png).hash;
                job.items.push({ x: t.x, y: t.y, size: t.size, hash, color: t.color });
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

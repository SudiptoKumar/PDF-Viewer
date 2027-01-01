import "./polyfill.js";
import {
    GlobalWorkerOptions,
    PasswordResponses,
    TextLayer,
    getDocument,
} from "pdfjs-dist";
import { getSimplifiedOutline } from "./outline.js";

GlobalWorkerOptions.workerSrc = "/viewer/js/worker.js";

// Continuous vertical scroll: every page is stacked in one column and
// rendered lazily when it approaches the viewport. Pages far from the
// current position are evicted to keep memory bounded on large documents.
let pdfDoc = null;
let outlineAbort = new AbortController();
let entries = [];
let zoomRatio = 1;
let orientationDegrees = 0;
let currentPage = 1;
let userZoomed = false;
let isTextLayerVisible = false;
let generation = 0;
let scrollQueued = false;
let placeholderBase = { width: 595, height: 842 };
let searchQuery = "";
let searchMatches = [];
let searchIndex = -1;
let pageTexts = null;
let pendingSearchPage = 0;
let viewMode = "continuous";

const pagesEl = document.getElementById("pages");
const MAX_RENDERED_PAGES = 9;
const PAGE_GAP = 12;

function insetCss(value) {
    return value / globalThis.devicePixelRatio;
}

function fitWidthZoom(baseWidth) {
    const ratio = document.body.clientWidth / baseWidth;
    return Math.max(Math.min(ratio, channel.getMaxZoomRatio()), channel.getMinZoomRatio());
}

function layoutPages() {
    const insetTop = viewMode === "present" ? 0 : insetCss(channel.getInsetTop());
    let topPad = insetTop + PAGE_GAP;
    if (viewMode !== "continuous") {
        const entry = entries[currentPage - 1];
        if (entry) {
            const pageHeight = entry.baseHeight * zoomRatio;
            const available = globalThis.innerHeight - insetTop;
            topPad = Math.max(viewMode === "present" ? 0 : topPad, insetTop +
                Math.max(0, (available - pageHeight) / 2));
        }
    }
    pagesEl.style.paddingTop = topPad + "px";
    pagesEl.style.paddingBottom = viewMode === "present" ? "0px" :
        (insetCss(channel.getInsetBottom()) + PAGE_GAP) + "px";
    pagesEl.style.paddingLeft = viewMode === "present" ? "0px" :
        insetCss(channel.getInsetLeft()) + "px";
    pagesEl.style.paddingRight = viewMode === "present" ? "0px" :
        insetCss(channel.getInsetRight()) + "px";
    for (const entry of entries) {
        const width = entry.baseWidth * zoomRatio;
        const height = entry.baseHeight * zoomRatio;
        entry.div.style.width = width + "px";
        entry.div.style.height = height + "px";
        entry.canvas.style.width = width + "px";
        entry.canvas.style.height = height + "px";
        entry.div.style.setProperty("--scale-factor", zoomRatio.toString());
        entry.textDiv.style.width = width + "px";
        entry.textDiv.style.height = height + "px";
    }
}

function captureAnchor(viewportY) {
    const docY = globalThis.scrollY + viewportY;
    for (const entry of entries) {
        const top = entry.div.offsetTop;
        const height = entry.div.offsetHeight || 1;
        if (docY < top + height || entry === entries[entries.length - 1]) {
            return { page: entry.pageNumber, fraction: Math.max(0, (docY - top) / height) };
        }
    }
    return { page: currentPage, fraction: 0 };
}

function restoreAnchor(anchor, viewportY) {
    const entry = entries[anchor.page - 1];
    if (!entry) {
        return;
    }
    const top = entry.div.offsetTop + anchor.fraction * entry.div.offsetHeight;
    globalThis.scrollTo(globalThis.scrollX, Math.max(0, top - viewportY));
}

function buildPages() {
    pagesEl.replaceChildren();
    entries = [];
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
        const div = document.createElement("div");
        div.className = "page";
        div.dataset.pageNumber = pageNumber.toString();
        const canvas = document.createElement("canvas");
        const textDiv = document.createElement("div");
        textDiv.className = "textLayer";
        div.append(canvas, textDiv);
        pagesEl.append(div);
        entries.push({
            pageNumber: pageNumber,
            div: div,
            canvas: canvas,
            textDiv: textDiv,
            page: null,
            baseWidth: placeholderBase.width,
            baseHeight: placeholderBase.height,
            renderedZoom: 0,
            renderedRotation: -1,
            rendering: false,
            task: null,
        });
    }
    layoutPages();
}

function evictFarPages() {
    const rendered = entries.filter((entry) => entry.renderedZoom !== 0);
    if (rendered.length <= MAX_RENDERED_PAGES) {
        return;
    }
    rendered.sort((a, b) =>
        Math.abs(b.pageNumber - currentPage) - Math.abs(a.pageNumber - currentPage));
    for (const entry of rendered.slice(0, rendered.length - MAX_RENDERED_PAGES)) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
        entry.textDiv.replaceChildren();
        entry.renderedZoom = 0;
        entry.renderedRotation = -1;
    }
}

function renderEntry(entry) {
    if (entry.rendering || !pdfDoc) {
        return;
    }
    if (entry.renderedZoom === zoomRatio && entry.renderedRotation === orientationDegrees) {
        return;
    }
    entry.rendering = true;
    const gen = generation;
    const renderZoom = zoomRatio;
    const renderRotation = orientationDegrees;
    pdfDoc.getPage(entry.pageNumber).then(function (page) {
        entry.page = page;
        const totalRotation = (renderRotation + page.rotate) % 360;
        const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
        if (entry.baseWidth !== baseViewport.width || entry.baseHeight !== baseViewport.height) {
            const anchor = captureAnchor(globalThis.innerHeight / 2);
            entry.baseWidth = baseViewport.width;
            entry.baseHeight = baseViewport.height;
            layoutPages();
            restoreAnchor(anchor, globalThis.innerHeight / 2);
        }
        const viewport = page.getViewport({ scale: renderZoom, rotation: totalRotation });
        const ratio = globalThis.devicePixelRatio;
        let renderViewport = viewport;
        const renderPixels = viewport.width * ratio * viewport.height * ratio;
        const maxRenderPixels = channel.getMaxRenderPixels();
        if (renderPixels > maxRenderPixels) {
            const adjustedScale = Math.sqrt(maxRenderPixels / renderPixels);
            renderViewport = page.getViewport({
                scale: renderZoom * adjustedScale,
                rotation: totalRotation,
            });
        }
        entry.canvas.width = Math.floor(renderViewport.width * ratio);
        entry.canvas.height = Math.floor(renderViewport.height * ratio);
        const context = entry.canvas.getContext("2d", { alpha: false });
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, entry.canvas.width, entry.canvas.height);
        context.scale(ratio, ratio);
        entry.task = page.render({ canvasContext: context, viewport: renderViewport });
        return entry.task.promise.then(function () {
            if (gen !== generation) {
                return null;
            }
            entry.textDiv.replaceChildren();
            const textLayer = new TextLayer({
                textContentSource: page.streamTextContent(),
                container: entry.textDiv,
                viewport: viewport,
            });
            entry.task = {
                promise: textLayer.render(),
                cancel: () => textLayer.cancel(),
            };
            return entry.task.promise;
        });
    }).then(function () {
        entry.rendering = false;
        entry.task = null;
        if (gen === generation) {
            entry.renderedZoom = renderZoom;
            entry.renderedRotation = renderRotation;
            entry.textDiv.hidden = false;
            highlightEntry(entry);
            if (pendingSearchPage === entry.pageNumber) {
                pendingSearchPage = 0;
                scrollToSearchMatch();
            }
            evictFarPages();
        } else {
            queueVisiblePages();
        }
    }).catch(function (error) {
        entry.rendering = false;
        entry.task = null;
        console.log("rendering error page " + entry.pageNumber + ": " + error);
    });
}

function applyViewMode() {
    document.body.classList.toggle("present", viewMode === "present");
    for (const entry of entries) {
        entry.div.style.display =
            viewMode !== "continuous" && entry.pageNumber !== currentPage ? "none" : "";
    }
}

function fitPageZoom(entry) {
    const widthRatio = document.body.clientWidth / entry.baseWidth;
    const heightRatio = globalThis.innerHeight / entry.baseHeight;
    return Math.max(Math.min(widthRatio, heightRatio, channel.getMaxZoomRatio()),
        channel.getMinZoomRatio());
}

globalThis.setViewMode = function (mode) {
    const wasPresent = viewMode === "present";
    viewMode = mode === "single" || mode === "present" ? mode : "continuous";
    const entry = entries[currentPage - 1];
    if (entry && viewMode === "present") {
        zoomRatio = fitPageZoom(entry);
        channel.setZoomRatio(zoomRatio);
        generation++;
        entry.renderedZoom = 0;
        entry.textDiv.replaceChildren();
    } else if (entry && wasPresent) {
        zoomRatio = fitWidthZoom(entry.baseWidth);
        channel.setZoomRatio(zoomRatio);
        generation++;
        for (const e of entries) {
            if (e.renderedZoom !== zoomRatio) {
                e.renderedZoom = 0;
                e.textDiv.replaceChildren();
            }
        }
    }
    applyViewMode();
    layoutPages();
    if (viewMode === "present" && entry && channel.setPresentPageSize) {
        channel.setPresentPageSize(entry.baseWidth, entry.baseHeight);
    }
    if (entries.length > 0) {
        globalThis.scrollToPage(currentPage);
    }
    queueVisiblePages();
};

function queueVisiblePages() {
    if (!pdfDoc) {
        return;
    }
    if (viewMode !== "continuous") {
        for (const n of [currentPage, currentPage + 1, currentPage - 1]) {
            const entry = entries[n - 1];
            if (entry) {
                renderEntry(entry);
            }
        }
        return;
    }
    const top = globalThis.scrollY - globalThis.innerHeight;
    const bottom = globalThis.scrollY + globalThis.innerHeight * 2;
    for (const entry of entries) {
        const entryTop = entry.div.offsetTop;
        const entryBottom = entryTop + entry.div.offsetHeight;
        if (entryBottom >= top && entryTop <= bottom) {
            renderEntry(entry);
        }
    }
}

function updateCurrentPage() {
    if (entries.length === 0 || viewMode !== "continuous") {
        return;
    }
    const probe = globalThis.scrollY + globalThis.innerHeight * 0.4;
    let page = 1;
    for (const entry of entries) {
        if (entry.div.offsetTop <= probe) {
            page = entry.pageNumber;
        } else {
            break;
        }
    }
    if (page !== currentPage) {
        currentPage = page;
        channel.setCurrentPage(page);
    }
}

let lastScrollY = 0;
let scrollDelta = 0;
globalThis.addEventListener("scroll", function () {
    const y = globalThis.scrollY;
    scrollDelta += y - lastScrollY;
    lastScrollY = y;
    if (channel.setToolbarVisibleFromScroll) {
        if (y < 40) {
            channel.setToolbarVisibleFromScroll(true);
            scrollDelta = 0;
        } else if (scrollDelta > 50) {
            channel.setToolbarVisibleFromScroll(false);
            scrollDelta = 0;
        } else if (scrollDelta < -30) {
            channel.setToolbarVisibleFromScroll(true);
            scrollDelta = 0;
        }
    }
    if (scrollQueued) {
        return;
    }
    scrollQueued = true;
    globalThis.requestAnimationFrame(function () {
        scrollQueued = false;
        updateCurrentPage();
        queueVisiblePages();
    });
}, { passive: true });

globalThis.scrollToPage = function (pageNumber) {
    const entry = entries[pageNumber - 1];
    if (!entry) {
        return;
    }
    currentPage = pageNumber;
    if (viewMode === "present" && channel.setPresentPageSize) {
        channel.setPresentPageSize(entry.baseWidth, entry.baseHeight);
    }
    if (viewMode === "present") {
        const fit = fitPageZoom(entry);
        if (Math.abs(fit - zoomRatio) > 0.001) {
            zoomRatio = fit;
            channel.setZoomRatio(zoomRatio);
            generation++;
            entry.renderedZoom = 0;
            entry.textDiv.replaceChildren();
        }
    }
    applyViewMode();
    if (viewMode !== "continuous") {
        layoutPages();
    }
    const top = entry.div.offsetTop - insetCss(channel.getInsetTop()) - PAGE_GAP;
    globalThis.scrollTo(0, Math.max(0, top));
    queueVisiblePages();
};

globalThis.onRenderPage = function (mode) {
    if (!pdfDoc || entries.length === 0) {
        return;
    }
    if (mode === 1 || mode === 2) {
        userZoomed = true;
    }
    const ratio = globalThis.devicePixelRatio;
    const focusY = mode === 2
        ? channel.getZoomFocusY() / ratio
        : globalThis.innerHeight / 2;
    const anchor = captureAnchor(focusY);
    const previousRotation = orientationDegrees;
    orientationDegrees = channel.getDocumentOrientationDegrees();
    const newZoom = channel.getZoomRatio();
    if (newZoom > 0) {
        zoomRatio = newZoom;
    }
    if (orientationDegrees !== previousRotation) {
        const swapped = Math.abs(orientationDegrees - previousRotation) % 180 !== 0;
        for (const entry of entries) {
            if (entry.page) {
                const totalRotation = (orientationDegrees + entry.page.rotate) % 360;
                const viewport = entry.page.getViewport({ scale: 1, rotation: totalRotation });
                entry.baseWidth = viewport.width;
                entry.baseHeight = viewport.height;
            } else if (swapped) {
                const width = entry.baseWidth;
                entry.baseWidth = entry.baseHeight;
                entry.baseHeight = width;
            }
            entry.renderedZoom = 0;
            entry.textDiv.replaceChildren();
        }
        if (swapped) {
            const width = placeholderBase.width;
            placeholderBase = { width: placeholderBase.height, height: width };
        }
    }
    if (mode === 2) {
        for (const entry of entries) {
            entry.textDiv.hidden = true;
        }
    } else {
        generation++;
        for (const entry of entries) {
            if (entry.renderedZoom !== zoomRatio) {
                entry.textDiv.hidden = true;
            }
        }
    }
    layoutPages();
    restoreAnchor(anchor, focusY);
    if (mode !== 2) {
        queueVisiblePages();
    }
};

globalThis.isTextSelected = function () {
    return globalThis.getSelection().toString() !== "";
};

globalThis.getDocumentOutline = function () {
    pdfDoc.getOutline().then(function (outline) {
        getSimplifiedOutline(outline, outlineAbort, pdfDoc).then(function (outlineEntries) {
            if (outlineEntries !== null) {
                channel.setDocumentOutline(JSON.stringify(outlineEntries));
            } else {
                channel.setDocumentOutline(null);
            }
        }).catch(function (error) {
            console.log("getSimplifiedOutline error: " + error);
        });
    }).catch(function (error) {
        console.log("pdfDoc.getOutline error: " + error);
    });
};

globalThis.abortDocumentOutline = function () {
    outlineAbort.abort();
    outlineAbort = new AbortController();
};

globalThis.toggleTextLayerVisibility = function () {
    let textLayerForeground = "red";
    if (isTextLayerVisible) {
        textLayerForeground = "transparent";
    }
    document.documentElement.style.setProperty("--text-layer-foreground", textLayerForeground);
    isTextLayerVisible = !isTextLayerVisible;
};

globalThis.loadDocument = function () {
    userZoomed = false;
    searchQuery = "";
    searchMatches = [];
    searchIndex = -1;
    pageTexts = null;
    pendingSearchPage = 0;
    generation++;
    const pdfPassword = channel.getPassword();
    const loadingTask = getDocument({
        url: "https://localhost/placeholder.pdf",
        cMapUrl: "https://localhost/viewer/cmaps/",
        cMapPacked: true,
        password: pdfPassword,
        iccUrl: "https://localhost/viewer/iccs/",
        useWasm: true,
        useSystemFonts: false,
        standardFontDataUrl: "https://localhost/viewer/standard_fonts/",
        wasmUrl: "https://localhost/viewer/wasm/"
    });
    loadingTask.onPassword = (_, error) => {
        if (error === PasswordResponses.NEED_PASSWORD) {
            channel.showPasswordPrompt();
        } else if (error === PasswordResponses.INCORRECT_PASSWORD) {
            channel.invalidPassword();
        }
    };
    loadingTask.promise.then(function (newDoc) {
        channel.onLoaded();
        pdfDoc = newDoc;
        channel.setNumPages(pdfDoc.numPages);
        pdfDoc.getMetadata().then(function (data) {
            channel.setDocumentProperties(JSON.stringify(data.info));
        }).catch(function (error) {
            console.log("getMetadata error: " + error);
        });
        pdfDoc.getOutline().then(function (outline) {
            channel.setHasDocumentOutline(outline && outline.length > 0);
        }).catch(function (error) {
            console.log("getOutline error: " + error);
        });
        orientationDegrees = channel.getDocumentOrientationDegrees();
        pdfDoc.getPage(1).then(function (firstPage) {
            const totalRotation = (orientationDegrees + firstPage.rotate) % 360;
            const viewport = firstPage.getViewport({ scale: 1, rotation: totalRotation });
            placeholderBase = { width: viewport.width, height: viewport.height };
            const existingZoom = channel.getZoomRatio();
            zoomRatio = existingZoom > 0 ? existingZoom : fitWidthZoom(viewport.width);
            channel.setZoomRatio(zoomRatio);
            buildPages();
            entries[0].page = firstPage;
            currentPage = Math.min(Math.max(channel.getPage(), 1), pdfDoc.numPages);
            globalThis.scrollToPage(currentPage);
            queueVisiblePages();
        }).catch(function (error) {
            console.log("getPage(1) error: " + error);
        });
    }, function (reason) {
        console.error(reason.name + ": " + reason.message);
        channel.onLoadError();
    });
};


function highlightEntry(entry) {
    const query = searchQuery.toLowerCase();
    const current = searchMatches[searchIndex];
    let seenOnPage = 0;
    for (const span of entry.textDiv.querySelectorAll("span")) {
        if (span.dataset.orig === undefined) {
            span.dataset.orig = span.textContent;
        }
        const original = span.dataset.orig;
        if (!query || !original.toLowerCase().includes(query)) {
            if (span.textContent !== original || span.querySelector("mark")) {
                span.textContent = original;
            }
            continue;
        }
        const lower = original.toLowerCase();
        span.replaceChildren();
        let position = 0;
        let found = lower.indexOf(query, position);
        while (found !== -1) {
            if (found > position) {
                span.append(document.createTextNode(original.slice(position, found)));
            }
            const mark = document.createElement("mark");
            mark.className = current && current.page === entry.pageNumber &&
                seenOnPage === current.ordinalOnPage
                ? "search-current" : "search-highlight";
            mark.textContent = original.slice(found, found + query.length);
            span.append(mark);
            seenOnPage++;
            position = found + query.length;
            found = lower.indexOf(query, position);
        }
        if (position < original.length) {
            span.append(document.createTextNode(original.slice(position)));
        }
    }
}

function highlightAll() {
    for (const entry of entries) {
        if (entry.renderedZoom !== 0) {
            highlightEntry(entry);
        }
    }
}

function scrollToSearchMatch() {
    const match = searchMatches[searchIndex];
    if (!match) {
        return;
    }
    const entry = entries[match.page - 1];
    if (!entry) {
        return;
    }
    currentPage = match.page;
    channel.setCurrentPage(match.page);
    if (entry.renderedZoom === 0) {
        pendingSearchPage = match.page;
        globalThis.scrollToPage(match.page);
        return;
    }
    highlightEntry(entry);
    const current = entry.textDiv.querySelector("mark.search-current");
    const offset = current ? current.offsetTop : 0;
    const top = entry.div.offsetTop + offset - insetCss(channel.getInsetTop()) - 72;
    globalThis.scrollTo(0, Math.max(0, top));
    queueVisiblePages();
}

async function extractPageTexts() {
    if (pageTexts) {
        return pageTexts;
    }
    pageTexts = [];
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
        const page = await pdfDoc.getPage(pageNumber);
        const content = await page.getTextContent();
        pageTexts.push(content.items.map((item) => item.str).join(" "));
    }
    return pageTexts;
}

globalThis.searchDocument = function (query) {
    searchQuery = query.trim();
    searchMatches = [];
    searchIndex = -1;
    if (!pdfDoc || searchQuery.length < 2) {
        channel.setSearchResults(0, 0);
        highlightAll();
        return;
    }
    const needle = searchQuery.toLowerCase();
    extractPageTexts().then(function (texts) {
        if (searchQuery.toLowerCase() !== needle) {
            return;
        }
        texts.forEach(function (text, index) {
            const haystack = text.toLowerCase();
            let ordinalOnPage = 0;
            let position = haystack.indexOf(needle);
            while (position !== -1) {
                searchMatches.push({ page: index + 1, ordinalOnPage: ordinalOnPage });
                ordinalOnPage++;
                position = haystack.indexOf(needle, position + needle.length);
            }
        });
        searchIndex = searchMatches.length > 0 ? 0 : -1;
        channel.setSearchResults(
            searchMatches.length,
            searchIndex >= 0 ? searchIndex + 1 : 0
        );
        highlightAll();
        scrollToSearchMatch();
    }).catch(function (error) {
        console.log("search error: " + error);
        channel.setSearchResults(0, 0);
    });
};

globalThis.searchNext = function () {
    if (searchMatches.length === 0) {
        return;
    }
    searchIndex = (searchIndex + 1) % searchMatches.length;
    channel.setSearchResults(searchMatches.length, searchIndex + 1);
    highlightAll();
    scrollToSearchMatch();
};

globalThis.searchPrevious = function () {
    if (searchMatches.length === 0) {
        return;
    }
    searchIndex = (searchIndex - 1 + searchMatches.length) % searchMatches.length;
    channel.setSearchResults(searchMatches.length, searchIndex + 1);
    highlightAll();
    scrollToSearchMatch();
};

globalThis.clearSearch = function () {
    searchQuery = "";
    searchMatches = [];
    searchIndex = -1;
    pendingSearchPage = 0;
    highlightAll();
};

let lastTapTime = 0;
document.addEventListener?.("selectionchange", function () {
    const text = globalThis.getSelection().toString();
    if (channel.setSelectionText) {
        channel.setSelectionText(text);
    }
});
globalThis.clearSelection = function () {
    globalThis.getSelection().removeAllRanges();
};
globalThis.copyAllText = function () {
    if (!pdfDoc) {
        return;
    }
    extractPageTexts().then(function (texts) {
        channel.copyText(texts.join("\n\n"));
    });
};
let touchStartX = 0;
let touchStartY = 0;
let touchLastX = 0;
let touchPrevX = 0;
let touchPrevTime = 0;
let swipeDragging = false;
let swipeAnimating = false;
let swipeNeighbor = null;
let swipeNeighborPage = 0;
const SWIPE_GAP = 24;

function clearSwipeStyles(entry) {
    if (!entry) {
        return;
    }
    entry.div.style.transition = "";
    entry.div.style.transform = "";
    entry.div.style.opacity = "";
    entry.div.style.willChange = "";
    entry.div.style.position = "";
    entry.div.style.top = "";
    entry.div.style.left = "";
    entry.div.style.zIndex = "";
    entry.textDiv.style.visibility = "";
}

// Gallery-style pager: current page and neighbour page sit side by side
// with a gap and move together under the finger, no fade, no stretch.
function positionSwipe(dx) {
    const entry = entries[currentPage - 1];
    if (!entry) {
        return;
    }
    const direction = dx < 0 ? -1 : 1;
    const targetPage = dx < 0 ? currentPage + 1 : currentPage - 1;
    const neighbor = entries[targetPage - 1] || null;
    if (neighbor !== swipeNeighbor) {
        if (swipeNeighbor) {
            clearSwipeStyles(swipeNeighbor);
            swipeNeighbor.div.style.display = "none";
        }
        swipeNeighbor = neighbor;
        swipeNeighborPage = neighbor ? targetPage : 0;
        if (neighbor) {
            renderEntry(neighbor);
            neighbor.div.style.display = "";
            neighbor.div.style.position = "absolute";
            neighbor.div.style.zIndex = "1";
            neighbor.textDiv.style.visibility = "hidden";
            neighbor.div.style.willChange = "transform";
        }
    }
    // Edge resistance when there is no page on that side.
    const effectiveDx = neighbor ? dx : dx * 0.25;
    entry.textDiv.style.visibility = "hidden";
    entry.div.style.willChange = "transform";
    entry.div.style.transition = "none";
    entry.div.style.transform = "translateX(" + effectiveDx + "px)";
    if (neighbor) {
        const pageWidth = entry.div.offsetWidth;
        const neighborWidth = neighbor.div.offsetWidth;
        const centerLeft = entry.div.offsetLeft + (pageWidth - neighborWidth) / 2;
        neighbor.div.style.top = (entry.div.offsetTop +
            (entry.div.offsetHeight - neighbor.div.offsetHeight) / 2) + "px";
        neighbor.div.style.left = centerLeft + "px";
        neighbor.div.style.transition = "none";
        neighbor.div.style.transform = "translateX(" +
            (effectiveDx - direction *
                ((pageWidth + neighborWidth) / 2 + SWIPE_GAP)) + "px)";
    }
}

function endSwipe(dx, dy) {
    const entry = entries[currentPage - 1];
    const neighbor = swipeNeighbor;
    const targetPage = swipeNeighborPage;
    const velocity = (touchLastX - touchPrevX) /
        Math.max(1, Date.now() - touchPrevTime);
    const width = globalThis.innerWidth;
    const shouldChange = neighbor && Math.abs(dy) < 120 &&
        (Math.abs(dx) > width * 0.18 ||
            (Math.abs(dx) > 40 && Math.abs(velocity) > 0.35 &&
                Math.sign(velocity) === Math.sign(dx)));
    swipeDragging = false;
    if (!entry) {
        swipeNeighbor = null;
        swipeNeighborPage = 0;
        return;
    }
    swipeAnimating = true;
    const direction = neighbor
        ? (targetPage > currentPage ? -1 : 1)
        : (dx < 0 ? -1 : 1);
    const pageWidth = entry.div.offsetWidth;
    const travel = neighbor
        ? (pageWidth + neighbor.div.offsetWidth) / 2 + SWIPE_GAP
        : pageWidth + SWIPE_GAP;
    const startPage = currentPage;
    const startMode = viewMode;
    const duration = shouldChange ? 280 : 240;
    const easing = "cubic-bezier(0.22, 0.61, 0.36, 1)";
    entry.div.style.transition = "transform " + duration + "ms " + easing;
    entry.div.style.transform = shouldChange
        ? "translateX(" + (direction * travel) + "px)"
        : "translateX(0px)";
    if (neighbor) {
        neighbor.div.style.transition = "transform " + duration + "ms " + easing;
        neighbor.div.style.transform = shouldChange
            ? "translateX(0px)"
            : "translateX(" + (-direction * travel) + "px)";
    }
    setTimeout(function () {
        if (currentPage !== startPage || viewMode !== startMode) {
            clearSwipeStyles(entry);
            if (neighbor) {
                clearSwipeStyles(neighbor);
                applyViewMode();
            }
            swipeNeighbor = null;
            swipeNeighborPage = 0;
            swipeAnimating = false;
            return;
        }
        if (shouldChange) {
            clearSwipeStyles(entry);
            clearSwipeStyles(neighbor);
            globalThis.scrollToPage(targetPage);
            channel.setCurrentPage(targetPage);
        } else {
            clearSwipeStyles(entry);
            if (neighbor) {
                clearSwipeStyles(neighbor);
                neighbor.div.style.display = "none";
            }
        }
        swipeNeighbor = null;
        swipeNeighborPage = 0;
        swipeAnimating = false;
    }, duration + 20);
}

globalThis.addEventListener("touchstart", function (event) {
    if (event.touches.length > 1 && swipeDragging) {
        const entry = entries[currentPage - 1];
        clearSwipeStyles(entry);
        if (swipeNeighbor) {
            clearSwipeStyles(swipeNeighbor);
            swipeNeighbor.div.style.display = "none";
            swipeNeighbor = null;
            swipeNeighborPage = 0;
        }
        swipeDragging = false;
    }
    if (event.touches.length === 1) {
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
        touchLastX = touchStartX;
        touchPrevX = touchStartX;
        touchPrevTime = Date.now();
        swipeDragging = false;
    }
}, { passive: true });
globalThis.addEventListener("touchmove", function (event) {
    if (viewMode === "continuous" || !pdfDoc || swipeAnimating ||
        event.touches.length !== 1) {
        return;
    }
    const dx = event.touches[0].clientX - touchStartX;
    const dy = event.touches[0].clientY - touchStartY;
    if (Date.now() - touchPrevTime > 80) {
        touchPrevX = touchLastX;
        touchPrevTime = Date.now();
    }
    touchLastX = event.touches[0].clientX;
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        event.preventDefault();
        swipeDragging = true;
        positionSwipe(dx);
    }
}, { passive: false });
globalThis.addEventListener("touchend", function (event) {
    if (viewMode === "continuous" || !pdfDoc || event.changedTouches.length !== 1) {
        return;
    }
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (viewMode === "present" && Math.abs(dx) < 20 && Math.abs(dy) < 20 &&
        !swipeAnimating) {
        if (swipeDragging) {
            endSwipe(0, 0);
        }
        const now = Date.now();
        if (now - lastTapTime < 350) {
            lastTapTime = 0;
            channel.exitPresentMode();
            return;
        }
        lastTapTime = now;
    }
    if (swipeDragging) {
        endSwipe(dx, dy);
    }
}, { passive: true });
globalThis.addEventListener("touchcancel", function () {
    if (swipeDragging) {
        endSwipe(0, 0);
    }
}, { passive: true });

globalThis.onresize = () => {
    if (pdfDoc !== null && entries.length > 0 && viewMode === "present") {
        const entry = entries[currentPage - 1];
        if (entry) {
            zoomRatio = fitPageZoom(entry);
            channel.setZoomRatio(zoomRatio);
            generation++;
            entry.renderedZoom = 0;
            entry.textDiv.replaceChildren();
            applyViewMode();
            layoutPages();
            globalThis.scrollTo(0, 0);
            queueVisiblePages();
        }
        return;
    }
    if (pdfDoc !== null && entries.length > 0 && !userZoomed) {
        const anchor = captureAnchor(globalThis.innerHeight / 2);
        zoomRatio = fitWidthZoom(placeholderBase.width);
        channel.setZoomRatio(zoomRatio);
        generation++;
        layoutPages();
        restoreAnchor(anchor, globalThis.innerHeight / 2);
        queueVisiblePages();
    }
};

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("pdfjs-dist", () => ({
    GlobalWorkerOptions: {},
    PasswordResponses: {},
    TextLayer: vi.fn(),
    getDocument: vi.fn(),
}));

beforeEach(() => {
    vi.resetModules();
    for (const name of [
        "onresize", "onRenderPage", "scrollToPage", "isTextSelected",
        "getDocumentOutline", "abortDocumentOutline",
        "toggleTextLayerVisibility", "loadDocument",
    ]) {
        vi.stubGlobal(name, undefined);
    }
    vi.stubGlobal("document", {
        body: { clientWidth: 600, clientHeight: 800 },
        getElementById: () => ({ style: {}, replaceChildren: vi.fn() }),
        documentElement: { style: { setProperty: vi.fn() } },
    });
    vi.stubGlobal("addEventListener", vi.fn());
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("continuous scroll viewer", () => {
    it("exposes scroll and render entry points", async () => {
        await import("./index.js");
        expect(typeof globalThis.scrollToPage).toBe("function");
        expect(typeof globalThis.onRenderPage).toBe("function");
        expect(typeof globalThis.loadDocument).toBe("function");
    });

    it("scrollToPage and onRenderPage are safe before a document loads", async () => {
        await import("./index.js");
        expect(() => globalThis.scrollToPage(3)).not.toThrow();
        expect(() => globalThis.onRenderPage(0)).not.toThrow();
        expect(() => globalThis.onRenderPage(1)).not.toThrow();
        expect(() => globalThis.onRenderPage(2)).not.toThrow();
    });
});

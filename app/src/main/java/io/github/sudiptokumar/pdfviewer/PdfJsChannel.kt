package io.github.sudiptokumar.pdfviewer

import android.webkit.JavascriptInterface
import io.github.sudiptokumar.pdfviewer.viewModel.PdfViewModel

class PdfJsChannel(private val viewModel: PdfViewModel) {

    companion object {
        internal const val MIN_ZOOM_RATIO = 0.2f
        internal const val MAX_ZOOM_RATIO = 10f
        private const val MAX_RENDER_PIXELS = 8_388_608
    }

    @JavascriptInterface
    fun setHasDocumentOutline(hasOutline: Boolean) {
        viewModel.setHasOutline(hasOutline)
    }

    @JavascriptInterface
    fun setDocumentOutline(outline: String) {
        viewModel.parseOutlineString(outline)
    }

    @JavascriptInterface
    fun getPage(): Int = viewModel.page.value

    @JavascriptInterface
    fun setCurrentPage(page: Int) {
        if (viewModel.page.value != page) {
            viewModel.setPage(page)
            viewModel.showPageIndicator()
        }
    }

    @JavascriptInterface
    fun setSearchResults(total: Int, current: Int) {
        viewModel.setSearchResults(total, current)
    }

    @JavascriptInterface
    fun setToolbarVisibleFromScroll(visible: Boolean) {
        if (viewModel.toolbarAutoHideEnabled) {
            viewModel.setToolbarVisible(visible)
        }
    }

    @JavascriptInterface
    fun setSelectionText(text: String) {
        viewModel.setSelectionText(text)
    }

    @JavascriptInterface
    fun copyText(text: String) {
        viewModel.requestCopyText(text)
    }

    @JavascriptInterface
    fun setPresentPageSize(width: Float, height: Float) {
        viewModel.setPresentPageSize(width, height)
    }

    @JavascriptInterface
    fun exitPresentMode() {
        viewModel.requestPresentExit()
    }

    @JavascriptInterface
    fun getZoomRatio(): Float = viewModel.zoomRatio.value

    @JavascriptInterface
    fun setZoomRatio(ratio: Float) {
        viewModel.setZoomRatio(ratio.coerceIn(MIN_ZOOM_RATIO, MAX_ZOOM_RATIO))
    }

    @JavascriptInterface
    fun getMaxRenderPixels(): Int = MAX_RENDER_PIXELS

    @JavascriptInterface
    fun getZoomFocusX(): Float = viewModel.zoomFocusX

    @JavascriptInterface
    fun getZoomFocusY(): Float = viewModel.zoomFocusY

    @JavascriptInterface
    fun getMinZoomRatio(): Float = MIN_ZOOM_RATIO

    @JavascriptInterface
    fun getMaxZoomRatio(): Float = MAX_ZOOM_RATIO

    @JavascriptInterface
    fun getInsetLeft(): Float = viewModel.insetLeft

    @JavascriptInterface
    fun getInsetTop(): Float = viewModel.insetTop

    @JavascriptInterface
    fun getInsetRight(): Float = viewModel.insetRight

    @JavascriptInterface
    fun getInsetBottom(): Float = viewModel.insetBottom

    @JavascriptInterface
    fun getDocumentOrientationDegrees(): Int = viewModel.documentOrientationDegrees.value

    @JavascriptInterface
    fun setNumPages(numPages: Int) {
        viewModel.setNumPages(numPages)
    }

    @JavascriptInterface
    fun setDocumentProperties(properties: String) {
        if (!viewModel.documentPropertiesLoaded.compareAndSet(false, true)) {
            throw SecurityException("setDocumentProperties already called")
        }
        val numPages = viewModel.numPages.value
        val uri = viewModel.uri.value ?: return
        viewModel.retrieveDocumentProperties(properties, numPages, uri)
    }

    @JavascriptInterface
    fun showPasswordPrompt() {
        viewModel.requestPasswordPrompt()
    }

    @JavascriptInterface
    fun invalidPassword() {
        viewModel.invalidPassword()
    }

    @JavascriptInterface
    fun onLoaded() {
        viewModel.validated()
    }

    @JavascriptInterface
    fun onLoadError() {
        viewModel.handleLoadError()
    }

    @JavascriptInterface
    fun getPassword(): String = viewModel.encryptedDocumentPassword
}

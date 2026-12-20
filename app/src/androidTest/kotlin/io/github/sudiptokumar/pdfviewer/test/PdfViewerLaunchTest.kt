package io.github.sudiptokumar.pdfviewer.test

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.sudiptokumar.pdfviewer.testrules.RetryRules
import io.github.sudiptokumar.pdfviewer.RetryableComposeRule
import io.github.sudiptokumar.pdfviewer.currentPage
import io.github.sudiptokumar.pdfviewer.testrules.OrientationRules
import io.github.sudiptokumar.pdfviewer.totalPages
import io.github.sudiptokumar.pdfviewer.util.PdfViewerLauncher
import io.github.sudiptokumar.pdfviewer.util.PdfViewerRobot
import io.github.sudiptokumar.pdfviewer.util.PdfViewerTestUtils
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.runner.RunWith

/**
 * Verifies bootstraps correctly under different intent configurations
 */
@RunWith(AndroidJUnit4::class)
class PdfViewerLaunchTest {

    private val composeRule = RetryableComposeRule()

    @get:Rule
    val rules: RuleChain = RuleChain
        .outerRule(RetryRules())
        .around(OrientationRules())
        .around(composeRule)

    private val robot = PdfViewerRobot(composeRule)

    @Before
    fun setup() {
        PdfViewerTestUtils.init(composeRule)
    }

    @Test
    fun coldLaunch_noIntent_showsDefaultUiState() {
        PdfViewerLauncher.launchDefault().use { scenario ->
            robot.assertWebViewVisible()
            robot.assertCrashUiHidden()
            robot.assertToolbarTitleIsAppName(scenario)

            scenario.onActivity {
                assertEquals(0, it.currentPage)
                assertEquals(0, it.totalPages)
            }
        }
    }

    @Test
    fun launch_withValidPdfIntent_initiatesLoading() {
        val uri = Uri.parse("content://localhost/test.pdf")
        PdfViewerLauncher.launchWithPdf(uri).use { scenario ->
            robot.assertWebViewVisible()
            robot.assertCrashUiHidden()

            scenario.onActivity {
                assertEquals(1, it.currentPage)
            }
        }
    }

    @Test
    fun launch_withInvalidMime_showsError() {
        val uri = Uri.parse("content://localhost/test.png")
        PdfViewerLauncher.launchWithMimeType(uri, "image/png").use { scenario ->
            PdfViewerTestUtils.waitForSnackbar(PdfViewerRobot.SnackbarMessage.InvalidMime)

            scenario.onActivity {
                assertEquals(0, it.currentPage)
            }
        }
    }

    @Test
    fun launch_withFileUri_showsLegacyFileUriSnackbar() {
        val uri = Uri.parse("file:///sdcard/Documents/test.pdf")
        PdfViewerLauncher.launchWithPdf(uri).use {
            PdfViewerTestUtils.waitForSnackbar(PdfViewerRobot.SnackbarMessage.LegacyFileUri)
        }
    }

    @Test
    fun launch_withUnreadablePdfUri_showsOpeningError() {
        PdfViewerLauncher.launchWithFakeUri().use {
            PdfViewerTestUtils.waitForSnackbar(PdfViewerRobot.SnackbarMessage.FileOpenError)
        }
    }

    @Test
    fun launch_withNullMime_proceedsWithLoading() {
        val uri = Uri.parse("content://localhost/test.pdf")
        PdfViewerLauncher.launchWithNullMimeType(uri).use { scenario ->
            robot.assertWebViewVisible()

            scenario.onActivity {
                assertEquals(1, it.currentPage)
            }
        }
    }
}

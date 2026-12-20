package io.github.sudiptokumar.pdfviewer.test

import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.sudiptokumar.pdfviewer.testrules.RetryRules
import io.github.sudiptokumar.pdfviewer.RetryableComposeRule
import io.github.sudiptokumar.pdfviewer.documentProperties
import io.github.sudiptokumar.pdfviewer.testrules.OrientationRules
import io.github.sudiptokumar.pdfviewer.totalPages
import io.github.sudiptokumar.pdfviewer.util.PdfViewerLauncher
import io.github.sudiptokumar.pdfviewer.util.PdfViewerRobot
import io.github.sudiptokumar.pdfviewer.util.PdfViewerTestUtils
import junit.framework.TestCase.assertEquals
import junit.framework.TestCase.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PdfViewerStreamErrorTest {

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
    fun loadPdf_streamFailsMidRead_showsError() {
        PdfViewerLauncher.launchWithFailingMidRead(
            "test-multipage.pdf",
            bytesBeforeFailure = 1024
        ).use { scenario ->
            PdfViewerTestUtils.waitForSnackbar(PdfViewerRobot.SnackbarMessage.FileOpenError)

            scenario.onActivity {
                assertNull(it.documentProperties)
                assertEquals(0, it.totalPages)
            }

            robot.assertWebViewVisible()
            robot.assertCrashUiHidden()
        }
    }
}

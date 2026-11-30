package app.selfnotes.widget

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetHeaderTest {
    private val home = listOf(WidgetCategory("Home", 0xFFE57373.toInt()))

    @Test
    fun `WIDGET-5 the categories go after the title when they fit`() {
        assertTrue(chipsFitBesideTitle("Groceries", home, widthDp = 250f, buttons = 2))
        assertTrue(chipsFitBesideTitle("Groceries", home + home + home, widthDp = 400f, buttons = 1))
    }

    @Test
    fun `WIDGET-5 the categories go under the title when they do not fit`() {
        assertFalse(chipsFitBesideTitle("Groceries", home, widthDp = 120f, buttons = 2))
        assertFalse(chipsFitBesideTitle("A rather long title for a small widget", home, widthDp = 250f, buttons = 2))
        val many = List(5) { WidgetCategory("Category $it", 0xFF64B5F6.toInt()) }
        assertFalse(chipsFitBesideTitle("Groceries", many, widthDp = 250f, buttons = 1))
    }

    @Test
    fun `WIDGET-5 no categories, or an unknown size, keeps the header as it was`() {
        assertFalse(chipsFitBesideTitle("Groceries", emptyList(), widthDp = 400f, buttons = 1))
        assertFalse(chipsFitBesideTitle("Groceries", home, widthDp = 0f, buttons = 1))
    }
}

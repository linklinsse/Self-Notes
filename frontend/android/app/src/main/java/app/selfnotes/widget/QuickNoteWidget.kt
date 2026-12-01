package app.selfnotes.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.datastore.preferences.core.Preferences
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.currentState
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.RowScope
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.selfnotes.R

/**
 * WIDGET-13: quick entry. Two buttons that open a new text note or a new list in the app, ready to
 * type. No data from the server: it only follows the theme (WIDGET-10).
 */
class QuickNoteWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent { QuickNoteContent(currentState()) }
    }
}

/** Not a SelfNotesWidgetReceiver: this widget has nothing to refresh every 15 minutes. */
class QuickNoteWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = QuickNoteWidget()
}

@Composable
fun QuickNoteContent(prefs: Preferences) {
    val context = LocalContext.current
    val colors = colorsOf(context, prefs)
    WidgetFrame(colors) {
        Row(
            modifier = GlanceModifier.fillMaxSize().padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            QuickButton(
                icon = R.drawable.ic_widget_text,
                label = context.getString(R.string.widget_quick_note),
                colors = colors,
                onClick = actionStartActivity(WidgetIntents.newNote(context, NoteKind.TEXT)),
            )
            Spacer(modifier = GlanceModifier.width(6.dp))
            QuickButton(
                icon = R.drawable.ic_widget_list,
                label = context.getString(R.string.widget_quick_list),
                colors = colors,
                onClick = actionStartActivity(WidgetIntents.newNote(context, NoteKind.LIST)),
            )
        }
    }
}

@Composable
private fun RowScope.QuickButton(icon: Int, label: String, colors: WidgetColors, onClick: Action) {
    Box(
        modifier = GlanceModifier
            .defaultWeight()
            .fillMaxHeight()
            .rounded(colors.accentFill, 14)
            .clickable(onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            WidgetIcon(icon, colors.onAccentFill, size = 18, description = null)
            Spacer(modifier = GlanceModifier.width(6.dp))
            Text(
                text = label,
                maxLines = 1,
                style = TextStyle(color = colors.onAccentFill.provider(), fontSize = 14.sp, fontWeight = FontWeight.Bold),
            )
        }
    }
}

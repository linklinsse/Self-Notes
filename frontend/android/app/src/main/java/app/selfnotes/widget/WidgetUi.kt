package app.selfnotes.widget

import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.format.DateUtils
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.datastore.preferences.core.Preferences
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import app.selfnotes.MainActivity
import app.selfnotes.R

/** Colors from a widget's state, or the saved theme before its first refresh (WIDGET-10). */
fun colorsOf(context: Context, prefs: Preferences): WidgetColors =
    prefs[WidgetKeys.THEME]?.let(WidgetColors::fromJson) ?: WidgetTheme.load(context)

fun Int.provider(): ColorProvider = ColorProvider(Color(this))

/**
 * A rounded background of [color]. Android 12+ rounds views itself; older versions get a shape
 * drawable tinted with the color, since cornerRadius does nothing there.
 */
fun GlanceModifier.rounded(color: Int, radius: Int): GlanceModifier =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        background(color.provider()).cornerRadius(radius.dp)
    } else {
        val shape = when {
            radius >= 18 -> R.drawable.widget_round_20
            radius >= 12 -> R.drawable.widget_round_12
            else -> R.drawable.widget_round_8
        }
        background(ImageProvider(shape), colorFilter = ColorFilter.tint(color.provider()))
    }

/** Opens the app, on a note or on a new note (deep links, architecture §6.2). */
object WidgetIntents {
    fun openApp(context: Context): Intent =
        Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)

    fun openNote(context: Context, noteId: String): Intent =
        Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData("selfnotes://notes/$noteId".toUri())

    fun newNote(context: Context, type: NoteKind): Intent =
        Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData("selfnotes://notes/new?type=${type.api}".toUri())
}

/**
 * The widget's rounded background. With [accent] (the color of a note's first category), it is
 * tinted and outlined with it, with a thick left bar, like the cards of the app's grid. With
 * [onClick], a tap anywhere that no button or row takes runs it.
 */
@Composable
fun WidgetFrame(
    colors: WidgetColors,
    accent: Int? = null,
    onClick: Action? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val root = GlanceModifier.fillMaxSize().appWidgetBackground().let { if (onClick != null) it.clickable(onClick) else it }
    if (accent == null) {
        Column(modifier = root.rounded(colors.surface, 20).padding(horizontal = 8.dp, vertical = 4.dp), content = content)
        return
    }
    Box(modifier = root.rounded(accent, 20).padding(start = 5.dp, top = 1.dp, end = 1.dp, bottom = 1.dp)) {
        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .rounded(mixColors(accent, colors.surface, CATEGORY_TINT), 19)
                .padding(horizontal = 7.dp, vertical = 3.dp),
            content = content,
        )
    }
}

/** Same tint as the cards of the app (CARD_CATEGORY_TINT, frontend/src/themes/tokens.ts). */
private const val CATEGORY_TINT = 0.07

/** A note's categories, as the app's chips: at most 3, then "+2". */
@Composable
fun CategoryChips(
    categories: List<WidgetCategory>,
    modifier: GlanceModifier = GlanceModifier.fillMaxWidth().padding(bottom = 3.dp),
) {
    if (categories.isEmpty()) return
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        categories.take(MAX_CHIPS).forEach { category ->
            Text(
                text = category.name,
                maxLines = 1,
                style = TextStyle(color = readableTextOn(category.color).provider(), fontSize = 11.sp, fontWeight = FontWeight.Medium),
                modifier = GlanceModifier.rounded(category.color, 8).padding(horizontal = 7.dp, vertical = 1.dp),
            )
            Spacer(modifier = GlanceModifier.width(4.dp))
        }
        if (categories.size > MAX_CHIPS) {
            Text(
                text = "+${categories.size - MAX_CHIPS}",
                style = TextStyle(color = categories[MAX_CHIPS].color.provider(), fontSize = 11.sp, fontWeight = FontWeight.Bold),
            )
        }
    }
}

private const val MAX_CHIPS = 3

/*
 * WIDGET-5: the Note widget puts the categories on the title's line when they fit. Glance cannot
 * measure text, so the widths are estimated, on the wide side: 13 sp bold for the title, 11 sp
 * for the chips.
 */
private const val HEADER_PADDING_DP = 20.0 // the frame's padding and its category bar
private const val HEADER_BUTTON_DP = 32.0
private const val TITLE_CHAR_DP = 8.0
private const val TITLE_GAP_DP = 6.0
private const val CHIP_CHAR_DP = 6.6
private const val CHIP_EXTRA_DP = 18.0 // padding inside the chip, space after it
private const val CHIPS_MORE_DP = 20.0 // "+2"

/** Whether [categories] fit after [title] on a header line [widthDp] wide that has [buttons] buttons. */
fun chipsFitBesideTitle(title: String, categories: List<WidgetCategory>, widthDp: Float, buttons: Int): Boolean {
    if (categories.isEmpty() || widthDp <= 0f) return false
    val room = widthDp - HEADER_PADDING_DP - buttons * HEADER_BUTTON_DP
    val chips = categories.take(MAX_CHIPS).sumOf { it.name.length * CHIP_CHAR_DP + CHIP_EXTRA_DP } +
        (if (categories.size > MAX_CHIPS) CHIPS_MORE_DP else 0.0)
    return title.length * TITLE_CHAR_DP + TITLE_GAP_DP + chips <= room
}

/**
 * One line: title, then [afterTitle] (the Note widget's categories, WIDGET-5), then [buttons],
 * the + and refresh buttons (WIDGET-7).
 */
@Composable
fun WidgetHeader(
    title: String,
    colors: WidgetColors,
    onTitle: Action,
    newNote: Action?,
    afterTitle: (@Composable () -> Unit)? = null,
    buttons: @Composable () -> Unit = {},
) {
    Row(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        val titleStyle = TextStyle(color = colors.accent.provider(), fontSize = 13.sp, fontWeight = FontWeight.Bold)
        if (afterTitle == null) {
            Text(text = title, maxLines = 1, style = titleStyle, modifier = GlanceModifier.defaultWeight().clickable(onTitle))
        } else {
            Row(modifier = GlanceModifier.defaultWeight().clickable(onTitle), verticalAlignment = Alignment.CenterVertically) {
                Text(text = title, maxLines = 1, style = titleStyle)
                Spacer(modifier = GlanceModifier.width(TITLE_GAP_DP.toInt().dp))
                afterTitle()
            }
        }
        buttons()
        if (newNote != null) {
            IconButton(R.drawable.ic_widget_add, LocalContext.current.getString(R.string.widget_new_note), colors.accent, newNote)
        }
        IconButton(R.drawable.ic_widget_refresh, LocalContext.current.getString(R.string.widget_refresh), colors.text2, actionRunCallback<RefreshAction>())
    }
}

@Composable
fun IconButton(icon: Int, description: String, tint: Int, onClick: Action) {
    Box(modifier = GlanceModifier.width(32.dp).height(24.dp).cornerRadius(12.dp).clickable(onClick), contentAlignment = Alignment.Center) {
        Image(
            provider = ImageProvider(icon),
            contentDescription = description,
            colorFilter = ColorFilter.tint(tint.provider()),
            modifier = GlanceModifier.size(16.dp),
        )
    }
}

@Composable
fun WidgetIcon(icon: Int, tint: Int, size: Int = 14, description: String? = null) {
    Image(
        provider = ImageProvider(icon),
        contentDescription = description,
        colorFilter = ColorFilter.tint(tint.provider()),
        modifier = GlanceModifier.size(size.dp),
    )
}

/**
 * A centered message, such as "No notes" or "Sign in to Self-Notes". In a widget's column, pass
 * `GlanceModifier.defaultWeight()` so that it takes the height left under the header.
 */
@Composable
fun WidgetMessage(
    text: String,
    colors: WidgetColors,
    modifier: GlanceModifier = GlanceModifier,
    onClick: Action? = null,
    extra: (@Composable () -> Unit)? = null,
) {
    val base = modifier.fillMaxWidth().padding(12.dp)
    Column(
        modifier = if (onClick != null) base.clickable(onClick) else base,
        verticalAlignment = Alignment.CenterVertically,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text = text, style = TextStyle(color = colors.text2.provider(), fontSize = 14.sp, textAlign = TextAlign.Center))
        extra?.let {
            Spacer(modifier = GlanceModifier.size(10.dp))
            it()
        }
    }
}

/**
 * The states every widget shares: signed out (WIDGET-9: it only offers to open the app), loading,
 * and nothing to show because the server could not answer. Returns false when the caller should
 * draw its data.
 */
@Composable
fun ColumnScope.showCommonStates(prefs: Preferences, colors: WidgetColors): Boolean {
    val context = LocalContext.current
    val fill = GlanceModifier.defaultWeight()
    when (WidgetStatus.of(prefs)) {
        WidgetStatus.SIGNED_OUT ->
            WidgetMessage(context.getString(R.string.widget_sign_in), colors, fill, onClick = actionStartActivity(WidgetIntents.openApp(context)))
        WidgetStatus.LOADING -> WidgetMessage(context.getString(R.string.widget_loading), colors, fill)
        WidgetStatus.ERROR ->
            WidgetMessage(context.getString(R.string.widget_unreachable), colors, fill, onClick = actionRunCallback<RefreshAction>())
        else -> return false
    }
    return true
}

/**
 * WIDGET-8: offline, the widget keeps its data and says when it was received. Under the header: a
 * long list never pushes it out of the widget.
 */
@Composable
fun StaleNotice(prefs: Preferences, colors: WidgetColors) {
    if (prefs[WidgetKeys.STALE] != true) return
    val updatedAt = prefs[WidgetKeys.UPDATED_AT] ?: return
    val context = LocalContext.current
    Row(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Spacer(modifier = GlanceModifier.width(2.dp))
        Text(
            text = context.getString(R.string.widget_offline_since, formatTime(context, updatedAt)),
            maxLines = 1,
            style = TextStyle(color = colors.text2.provider(), fontSize = 11.sp),
        )
    }
}

/** "14:05", or "12 Nov, 14:05" when it was not today. */
fun formatTime(context: Context, ms: Long): String {
    val flags = if (DateUtils.isToday(ms)) {
        DateUtils.FORMAT_SHOW_TIME
    } else {
        DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH
    }
    return DateUtils.formatDateTime(context, ms, flags)
}

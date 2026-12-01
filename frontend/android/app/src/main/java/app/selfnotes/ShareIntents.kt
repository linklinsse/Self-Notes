package app.selfnotes

import android.content.Intent
import android.net.Uri

/**
 * NOTE-29: text shared to Self-Notes from another app (Android's share sheet) becomes a new note.
 * The share intent is turned into the app link selfnotes://notes/new?type=text&title=…&text=…,
 * which the page already opens (architecture §6.2): Capacitor hands VIEW links to it.
 */
object ShareIntents {
    /** Shared text is cut there: a note holds at most 1 MB, and an intent should stay small. */
    const val MAX_TEXT = 100_000

    fun asNewNoteLink(intent: Intent): Intent {
        if (intent.action != Intent.ACTION_SEND || intent.type?.startsWith("text/") != true) return intent
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty().take(MAX_TEXT)
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().take(200)
        if (text.isBlank() && subject.isBlank()) return intent
        return Intent(intent).setAction(Intent.ACTION_VIEW).setType(null).setData(link(subject, text))
    }

    fun link(subject: String, text: String): Uri =
        Uri.Builder()
            .scheme("selfnotes")
            .authority("notes")
            .appendPath("new")
            .appendQueryParameter("type", "text")
            .apply { if (subject.isNotBlank()) appendQueryParameter("title", subject.trim()) }
            .appendQueryParameter("text", text)
            .build()
}

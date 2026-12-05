<?php

namespace App\Support;

use ArPHP\I18N\Arabic;

/**
 * DomPDF does not perform Arabic joining or bidi shaping. Pre-shape text so it renders
 * correctly as a left-to-right visual glyph stream (see ar-php utf8Glyphs).
 */
final class PdfArabicText
{
    private static ?Arabic $arabic = null;

    public static function shape(?string $text): string
    {
        if ($text === null || $text === '') {
            return $text ?? '';
        }

        if (! preg_match('/\p{Arabic}/u', $text)) {
            return $text;
        }

        if (self::$arabic === null) {
            self::$arabic = new Arabic;
        }

        return self::$arabic->utf8Glyphs($text, 500, true, false);
    }
}

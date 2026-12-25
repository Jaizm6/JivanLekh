import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_LIGHT_HEADER = '#EDE8D2';
export const DEFAULT_LIGHT_NAV = '#FFFFFF';
export const DEFAULT_DARK_HEADER = '#221C17';
export const DEFAULT_DARK_NAV = '#211B16';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function assertHex(color, label) {
  if (!HEX_COLOR_RE.test(color)) {
    throw new Error(`Invalid ${label} hex color: ${String(color)}`);
  }
  return color.toUpperCase();
}

function upsertStyleItem(block, name, value) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const itemRe = new RegExp(`([ \\t]*)<item\\s+name="${escapedName}">[\\s\\S]*?<\\/item>`);
  const replacement = `<item name="${name}">${value}</item>`;
  if (itemRe.test(block)) {
    return block.replace(itemRe, `$1${replacement}`);
  }
  return block.replace(/([ \t]*)<\/style>/, `$1    ${replacement}\n$1</style>`);
}

function removeStyleItem(block, name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const itemRe = new RegExp(`[ \\t]*<item\\s+name="${escapedName}">[\\s\\S]*?<\\/item>\\r?\\n?`, 'g');
  return block.replace(itemRe, '');
}

/**
 * Patches the base `values/styles.xml` so `AppTheme.NoActionBar` sets Warm Cream
 * light defaults and never opts out of edge-to-edge (we use Capacitor's
 * `android.adjustMarginsForEdgeToEdge: "auto"` as the single inset mechanism).
 */
export function patchStylesXml(xml, options = {}) {
  const header = assertHex(options.lightHeader ?? DEFAULT_LIGHT_HEADER, 'lightHeader');
  const nav = assertHex(options.lightNav ?? DEFAULT_LIGHT_NAV, 'lightNav');

  const styleRe = /<style\s+name="AppTheme\.NoActionBar"[^>]*>[\s\S]*?<\/style>/;
  const match = xml.match(styleRe);
  if (!match) {
    throw new Error('Could not find AppTheme.NoActionBar style in values/styles.xml');
  }

  let block = match[0];
  // Ensure there is no conflicting opt-out flag alongside adjustMarginsForEdgeToEdge.
  block = removeStyleItem(block, 'android:windowOptOutEdgeToEdgeEnforcement');
  block = upsertStyleItem(block, 'android:windowBackground', header);
  block = upsertStyleItem(block, 'android:statusBarColor', header);
  block = upsertStyleItem(block, 'android:navigationBarColor', nav);

  return xml.replace(styleRe, block);
}

/**
 * Generates or patches an overlay `styles.xml` (night / v23 / v27) with a clean
 * `AppTheme.NoActionBar` override.
 */
function buildOverlayStylesXml(items) {
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">',
    '        <item name="windowActionBar">false</item>',
    '        <item name="windowNoTitle">true</item>',
    '        <item name="android:background">@null</item>',
    ...items.map(([name, value]) => `        <item name="${name}">${value}</item>`),
    '    </style>',
    '</resources>',
    '',
  ];
  return lines.join('\n');
}

export function patchOverlayStylesXml(existingXml, items) {
  if (!existingXml) {
    return buildOverlayStylesXml(items);
  }
  const styleRe = /<style\s+name="AppTheme\.NoActionBar"[^>]*>[\s\S]*?<\/style>/;
  const match = existingXml.match(styleRe);
  if (!match) {
    return buildOverlayStylesXml(items);
  }
  let block = removeStyleItem(match[0], 'android:windowOptOutEdgeToEdgeEnforcement');
  for (const [name, value] of items) {
    block = upsertStyleItem(block, name, value);
  }
  return existingXml.replace(styleRe, block);
}

const JAVA_IMPORTS = [
  'import android.content.res.Configuration;',
  'import android.graphics.Color;',
  'import android.os.Build;',
  'import android.os.Bundle;',
  'import android.view.Gravity;',
  'import android.view.View;',
  'import android.view.ViewGroup;',
  'import android.view.Window;',
  'import android.webkit.JavascriptInterface;',
  'import android.widget.FrameLayout;',
  'import androidx.core.graphics.Insets;',
  'import androidx.core.view.ViewCompat;',
  'import androidx.core.view.WindowCompat;',
  'import androidx.core.view.WindowInsetsCompat;',
  'import androidx.core.view.WindowInsetsControllerCompat;',
];

const MANAGED_START = '    // BEGIN JIVANLEKH_SYSTEM_BARS';
const MANAGED_END = '    // END JIVANLEKH_SYSTEM_BARS';

function buildManagedMainActivityBlock() {
  return [
    MANAGED_START,
    `    private static final String JL_DEFAULT_LIGHT_HEADER = "${DEFAULT_LIGHT_HEADER}";`,
    `    private static final String JL_DEFAULT_LIGHT_NAV = "${DEFAULT_LIGHT_NAV}";`,
    `    private static final String JL_DEFAULT_DARK_HEADER = "${DEFAULT_DARK_HEADER}";`,
    `    private static final String JL_DEFAULT_DARK_NAV = "${DEFAULT_DARK_NAV}";`,
    '    private static final int JL_ANDROID_15_API = 35;',
    '',
    '    private boolean jlHasExplicitStyle = false;',
    '    private View jlNavBarScrim = null;',
    '',
    '    @Override',
    '    public void onCreate(Bundle savedInstanceState) {',
    '        super.onCreate(savedInstanceState);',
    '        if (getBridge() != null && getBridge().getWebView() != null) {',
    '            getBridge().getWebView().addJavascriptInterface(new JivanLekhSystemBarsBridge(), "JivanLekhSystemBars");',
    '        }',
    '        jlApplySystemDefaultBars();',
    '    }',
    '',
    '    @Override',
    '    public void onConfigurationChanged(Configuration newConfig) {',
    '        super.onConfigurationChanged(newConfig);',
    '        if (!jlHasExplicitStyle) {',
    '            jlApplySystemDefaultBars();',
    '        }',
    '    }',
    '',
    '    private void jlApplySystemDefaultBars() {',
    '        int nightMask = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;',
    '        boolean isDark = nightMask == Configuration.UI_MODE_NIGHT_YES;',
    '        jlApplyBarColors(',
    '            isDark ? JL_DEFAULT_DARK_HEADER : JL_DEFAULT_LIGHT_HEADER,',
    '            isDark,',
    '            isDark ? JL_DEFAULT_DARK_NAV : JL_DEFAULT_LIGHT_NAV',
    '        );',
    '    }',
    '',
    '    private static boolean jlIsValidHex(String value) {',
    '        if (value == null || value.length() != 7 || value.charAt(0) != \'#\') {',
    '            return false;',
    '        }',
    '        for (int i = 1; i < 7; i++) {',
    '            char c = value.charAt(i);',
    '            boolean ok = (c >= \'0\' && c <= \'9\') || (c >= \'a\' && c <= \'f\') || (c >= \'A\' && c <= \'F\');',
    '            if (!ok) {',
    '                return false;',
    '            }',
    '        }',
    '        return true;',
    '    }',
    '',
    '    private void jlEnsureNavBarScrim(View decorView) {',
    '        if (Build.VERSION.SDK_INT < JL_ANDROID_15_API || jlNavBarScrim != null || !(decorView instanceof FrameLayout)) {',
    '            return;',
    '        }',
    '        final View scrim = new View(this);',
    '        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(',
    '            ViewGroup.LayoutParams.MATCH_PARENT,',
    '            0,',
    '            Gravity.BOTTOM',
    '        );',
    '        scrim.setClickable(false);',
    '        scrim.setFocusable(false);',
    '        ((FrameLayout) decorView).addView(scrim, 0, lp);',
    '        ViewCompat.setOnApplyWindowInsetsListener(scrim, (v, insets) -> {',
    '            Insets nav = insets.getInsets(WindowInsetsCompat.Type.navigationBars());',
    '            ViewGroup.LayoutParams current = v.getLayoutParams();',
    '            if (current != null && current.height != nav.bottom) {',
    '                current.height = nav.bottom;',
    '                v.setLayoutParams(current);',
    '            }',
    '            return insets;',
    '        });',
    '        jlNavBarScrim = scrim;',
    '    }',
    '',
    '    @SuppressWarnings("deprecation")',
    '    private void jlApplyBarColors(final String headerHex, final boolean isDark, final String navHex) {',
    '        if (!jlIsValidHex(headerHex) || !jlIsValidHex(navHex)) {',
    '            return;',
    '        }',
    '        runOnUiThread(() -> {',
    '            Window window = getWindow();',
    '            if (window == null) {',
    '                return;',
    '            }',
    '            int headerColor = Color.parseColor(headerHex);',
    '            int navColor = Color.parseColor(navHex);',
    '            View decorView = window.getDecorView();',
    '            if (decorView != null) {',
    '                decorView.setBackgroundColor(headerColor);',
    '                jlEnsureNavBarScrim(decorView);',
    '                if (jlNavBarScrim != null) {',
    '                    jlNavBarScrim.setBackgroundColor(navColor);',
    '                }',
    '            }',
    '            if (Build.VERSION.SDK_INT < JL_ANDROID_15_API) {',
    '                window.setStatusBarColor(headerColor);',
    '                window.setNavigationBarColor(navColor);',
    '            }',
    '            if (decorView != null) {',
    '                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);',
    '                if (controller != null) {',
    '                    controller.setAppearanceLightStatusBars(!isDark);',
    '                    controller.setAppearanceLightNavigationBars(!isDark);',
    '                }',
    '            }',
    '        });',
    '    }',
    '',
    '    private final class JivanLekhSystemBarsBridge {',
    '        @JavascriptInterface',
    '        public void setStyle(String headerHex, boolean isDark, String navHex) {',
    '            if (!jlIsValidHex(headerHex) || !jlIsValidHex(navHex)) {',
    '                return;',
    '            }',
    '            jlHasExplicitStyle = true;',
    '            jlApplyBarColors(headerHex, isDark, navHex);',
    '        }',
    '    }',
    MANAGED_END,
  ].join('\n');
}

/**
 * Patches `MainActivity.java` idempotently with the `JivanLekhSystemBars` JS
 * interface and Android 15+ system bar background/contrast handling.
 */
export function patchMainActivityJava(source) {
  let out = source.replace(/\r\n/g, '\n');

  // Ensure all required imports exist exactly once.
  const missingImports = JAVA_IMPORTS.filter((imp) => !out.includes(imp));
  if (missingImports.length > 0) {
    const pkgMatch = out.match(/^package\s+[^;]+;\s*\n/m);
    if (!pkgMatch) {
      throw new Error('Could not locate package declaration in MainActivity.java');
    }
    const insertAt = pkgMatch.index + pkgMatch[0].length;
    out = out.slice(0, insertAt) + '\n' + missingImports.join('\n') + '\n' + out.slice(insertAt);
  }

  const block = buildManagedMainActivityBlock();
  const managedRe = new RegExp(`${MANAGED_START}[\\s\\S]*?${MANAGED_END}`);
  if (managedRe.test(out)) {
    return out.replace(managedRe, block);
  }

  const classCloseIdx = out.lastIndexOf('}');
  if (classCloseIdx === -1) {
    throw new Error('Could not locate closing brace in MainActivity.java');
  }
  const before = out.slice(0, classCloseIdx).replace(/[ \t]*$/, '');
  const prefix = before.endsWith('{') ? '\n' : '\n\n';
  return `${before}${prefix}${block}\n}\n`;
}

export function findMainActivityPath(androidDir) {
  const javaRoot = path.join(androidDir, 'app', 'src', 'main', 'java');
  if (!fs.existsSync(javaRoot)) {
    throw new Error(`Android java source directory not found: ${javaRoot}`);
  }
  const stack = [javaRoot];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name === 'MainActivity.java') {
        return fullPath;
      }
    }
  }
  throw new Error(`MainActivity.java not found under ${javaRoot}`);
}

function writeIfChanged(filePath, nextContent, changedFiles) {
  const prev = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
  if (prev === nextContent) {
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, nextContent, 'utf8');
  changedFiles.push(filePath);
}

/**
 * Applies all PART 3B system-bar patches to a Capacitor-generated Android directory.
 * Safe and idempotent when run repeatedly.
 */
export function patchAndroidProject(androidDir, options = {}) {
  const lightHeader = assertHex(options.lightHeader ?? DEFAULT_LIGHT_HEADER, 'lightHeader');
  const lightNav = assertHex(options.lightNav ?? DEFAULT_LIGHT_NAV, 'lightNav');
  const darkHeader = assertHex(options.darkHeader ?? DEFAULT_DARK_HEADER, 'darkHeader');
  const darkNav = assertHex(options.darkNav ?? DEFAULT_DARK_NAV, 'darkNav');

  if (!fs.existsSync(androidDir)) {
    throw new Error(`Android directory not found: ${androidDir}`);
  }

  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  const changedFiles = [];

  const stylesPath = path.join(resDir, 'values', 'styles.xml');
  if (!fs.existsSync(stylesPath)) {
    throw new Error(`styles.xml not found: ${stylesPath}`);
  }
  const stylesXml = fs.readFileSync(stylesPath, 'utf8');
  writeIfChanged(
    stylesPath,
    patchStylesXml(stylesXml, { lightHeader, lightNav }),
    changedFiles
  );

  const overlays = [
    {
      rel: path.join('values-night', 'styles.xml'),
      items: [
        ['android:windowBackground', darkHeader],
        ['android:statusBarColor', darkHeader],
        ['android:navigationBarColor', darkNav],
      ],
    },
    {
      rel: path.join('values-v23', 'styles.xml'),
      items: [['android:windowLightStatusBar', 'true']],
    },
    {
      rel: path.join('values-night-v23', 'styles.xml'),
      items: [['android:windowLightStatusBar', 'false']],
    },
    {
      rel: path.join('values-v27', 'styles.xml'),
      items: [
        ['android:windowLightStatusBar', 'true'],
        ['android:windowLightNavigationBar', 'true'],
      ],
    },
    {
      rel: path.join('values-night-v27', 'styles.xml'),
      items: [
        ['android:windowLightStatusBar', 'false'],
        ['android:windowLightNavigationBar', 'false'],
      ],
    },
  ];

  for (const overlay of overlays) {
    const filePath = path.join(resDir, overlay.rel);
    const prev = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
    writeIfChanged(filePath, patchOverlayStylesXml(prev, overlay.items), changedFiles);
  }

  const mainActivityPath = findMainActivityPath(androidDir);
  const mainActivitySrc = fs.readFileSync(mainActivityPath, 'utf8');
  writeIfChanged(mainActivityPath, patchMainActivityJava(mainActivitySrc), changedFiles);

  return { changedFiles, mainActivityPath };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const targetDir = path.resolve(process.argv[2] ?? 'android');
  const result = patchAndroidProject(targetDir);
  process.stdout.write(
    `Patched Android system bars (${result.changedFiles.length} file(s) updated) in ${targetDir}\n`
  );
}

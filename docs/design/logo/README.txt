Monelle app icon (option G: Monogram)

ios/
  AppIcon-1024.png       App Store and Xcode app icon. Square, no transparency: iOS rounds the corners itself.
  AppIcon-dark-1024.png  Dark-mode version for iOS 18+.

android/
  play-store-512.png         Google Play listing icon.
  adaptive-foreground.png    Adaptive icon front layer (transparent, artwork inside the safe zone).
  adaptive-background.png    Adaptive icon back layer (solid green).
  adaptive-monochrome.png    Themed-icon layer for Android 13+.

web/
  favicon.svg, favicon-32.png   Browser tab icon.
  apple-touch-icon.png          Icon when the web app is added to an iPhone home screen.

source/
  SVG masters. The M is converted to outlines (no font needed).

Colours: green #4E7A62, cream #FBF5EF, sun #F4B98C, dark background #1F2A24.
Letter: Fraunces (SIL Open Font License), weight 600, SOFT 100.

With Capacitor: copy AppIcon-1024.png to assets/icon-only.png, adaptive-foreground.png to
assets/icon-foreground.png and adaptive-background.png to assets/icon-background.png,
then run: npx @capacitor/assets generate

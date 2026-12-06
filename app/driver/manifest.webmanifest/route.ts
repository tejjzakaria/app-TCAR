/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/**
 * The driver app's web app manifest: what the phone shows when the app is
 * added to the home screen (name, icon, colours), and that it opens /driver
 * full screen. Only the driver pages link to it, so the portal never offers
 * to install itself.
 */
export function GET() {
  return Response.json(
    {
      id: "/driver",
      name: "Team Cargo Driver",
      short_name: "Team Cargo",
      description: "Your route, shifts and van check.",
      lang: "nl",
      start_url: "/driver",
      // The whole site. With "/driver", iOS 26 treats Today (/driver itself)
      // as outside the app and shows Safari's address bar and buttons.
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#063A1F",
      theme_color: "#063A1F",
      icons: [
        { src: "/driver/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/driver/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/driver/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}

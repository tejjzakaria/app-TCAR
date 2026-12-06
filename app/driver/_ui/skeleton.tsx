/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** Empty frosted cards while a driver page loads. */
export function DriverSkeleton({ cards = [64, 260, 120], bare = false }: { cards?: number[]; bare?: boolean }) {
  return (
    <main className={bare ? "drv-main bare" : "drv-main"} aria-busy="true">
      {cards.map((h, i) => (
        <div key={i} className="glass" style={{ height: h, borderRadius: i === 0 ? 18 : 26, opacity: i === 0 ? 0.6 : 1 }} />
      ))}
    </main>
  );
}

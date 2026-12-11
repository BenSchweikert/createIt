/** Renders a module icon: inner SVG markup for a 24x24 viewBox, drawn with currentColor. */
export function Icon({ svg, size = 24 }: { svg?: string; size?: number }) {
  if (!svg) return <span className="icon-placeholder" style={{ width: size, height: size }} />;
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

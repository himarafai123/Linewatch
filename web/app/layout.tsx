import "./style.css";
export const metadata = {
  title: "Linewatch | Service monitoring",
  description:
    "Uptime, performance and incident response for small engineering teams.",
  icons: { icon: "/mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

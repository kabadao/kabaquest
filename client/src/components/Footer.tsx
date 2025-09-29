import { RiTwitterXFill, RiDiscordFill, RiGlobalLine } from "react-icons/ri";

export default function Footer() {
  return (
    <footer className="w-full border-t px-4 py-6 text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="text-center sm:text-left">
          © 2025 KABADAO - All right reserved
        </div>
        <nav className="flex items-center gap-4">
          <a
            href="https://kabadao.com/"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="KABADAO Website"
            className="hover:text-foreground transition-colors"
          >
            <RiGlobalLine size={20} />
          </a>
          <a
            href="https://discord.com/invite/c372YHkPCn"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="Discord"
            className="hover:text-foreground transition-colors"
          >
            <RiDiscordFill size={20} />
          </a>
          <a
            href="https://x.com/kabadaox"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="X (Twitter)"
            className="hover:text-foreground transition-colors"
          >
            <RiTwitterXFill size={20} />
          </a>
        </nav>
      </div>
    </footer>
  );
}

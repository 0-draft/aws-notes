import { useLang } from "@/i18n/useLang";
import { AS_OF } from "@/data/asOf";
import { DX_DEEP } from "@/data/site";
import { ROUTES } from "@/data/routes";
import { Shield } from "@/components/ui";

const C = {
  disclaimer: {
    en: "Independent explainer, not affiliated with or endorsed by Amazon Web Services. Prices and quotas change; check the AWS documentation before you design or buy.",
    ja: "AWS とは無関係の非公式解説です。料金やクォータは変わるので、設計・購入前に必ず AWS 公式ドキュメントを確認してください。",
  },
  asOf: (d: string) => ({
    en: `Prices, quotas and launches checked against AWS documentation, What's New posts and the AWS Price List API as of ${d}; each research note gives its own verification date. Prices are USD list prices.`,
    ja: `料金・クォータ・新発表は ${d} 時点の AWS 公式ドキュメント・What's New・Price List API で確認済み (各調査ノートに個別の確認日あり)。料金は USD の表示価格です。`,
  }),
  notes: {
    en: "Research notes (Markdown, with sources)",
    ja: "調査ノート (Markdown・出典つき)",
  },
  more: { en: "Go deeper", ja: "さらに深く" },
};

/**
 * `home` prefixes every link back into the road map: empty on the map itself,
 * the site root on a deep-dive page.
 */
export function Footer({
  home = "",
  asOf = AS_OF,
}: { home?: string; asOf?: string } = {}) {
  const { t } = useLang();
  return (
    <footer className="mt-16 border-t-4 border-[var(--lane)] bg-[var(--sign)] py-10 text-[var(--sign-ink)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 text-sm sm:px-6">
        {/* The destination sign: every road again, each one a way back in. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <p className="text-2xl font-black">
            {t({ en: "You have arrived", ja: "到着しました" })}
          </p>
          <ul className="flex flex-wrap gap-1.5 sm:gap-2">
            {ROUTES.map((r) => (
              <li key={r.id}>
                <a
                  href={`${home}#${r.section}`}
                  title={t(r.name)}
                  // Lead with the visible shield text so voice users can say
                  // what they see (WCAG 2.5.3 Label in Name).
                  aria-label={`${r.shield}: ${t(r.name)}`}
                  className="inline-flex min-h-10 items-center"
                >
                  <Shield label={r.shield} color={r.color} size="sm" />
                </a>
              </li>
            ))}
          </ul>
          <a href={`${home}#top`} className="ml-auto font-bold underline">
            {t({ en: "Back to the map ↑", ja: "地図に戻る ↑" })}
          </a>
        </div>
        <p>{t(C.asOf(asOf))}</p>
        <p>{t(C.disclaimer)}</p>
        <p className="mt-2 font-bold">{t(C.more)}</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          <li>
            <a className="underline" href={DX_DEEP}>
              {t({
                en: "Direct Connect, up close (this site)",
                ja: "Direct Connect を深掘り (このサイト内)",
              })}
            </a>
          </li>
          <li>
            <a
              className="underline"
              href="https://0-draft.github.io/aws-notes/credentials/"
            >
              AWS credentials and SigV4
            </a>
          </li>
          <li>
            <a className="underline" href="https://0-draft.github.io/aws-notes/s3/">
              S3 Atlas
            </a>
          </li>
        </ul>
        <p className="mt-2 flex flex-wrap gap-4 text-xs">
          <a className="underline" href={t({ en: "/aws-notes/", ja: "/aws-notes/ja/" })}>
            AWS Notes
          </a>
          <a
            className="underline"
            href="https://github.com/0-draft/aws-notes/tree/main/guides/connectivity"
          >
            github.com/0-draft/aws-notes/tree/main/guides/connectivity
          </a>
          <a
            className="underline"
            href="https://github.com/0-draft/aws-notes/tree/main/guides/connectivity/docs"
          >
            {t(C.notes)}
          </a>
          <span>MIT License</span>
        </p>
      </div>
    </footer>
  );
}

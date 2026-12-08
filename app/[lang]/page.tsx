import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { isLang } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionary";
import { currentVersion, races, site, wiki } from "@/lib/data";
import { getPatch, listPatchVersions } from "@/lib/patches";
import { MediaRow } from "@/components/MediaSlot";
import { hasMedia } from "@/lib/media";

const HOME_MEDIA = ["home-draft", "home-observer", "home-hud"];

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  const d = getDictionary(lang);
  const t = (ko: string, en: string) => (lang === "ko" ? ko : en);
  const name = (u: { ko: string; en: string }) => u[lang];

  const [latest, ...older] = listPatchVersions().map((v) => getPatch(v, lang)!);

  const phases = [
    ["ban", "BAN", t("상대의 선택지를 지웁니다. 0·1·3·5밴, 스네이크 순서 지원.", "Strike options from your opponent. 0·1·3·5 bans, snake order supported.")],
    ["pick", "HIDDEN PICK", t("살아남은 그룹에서 기본 유닛과 확장 유닛 중 하나를 숨긴 채 선택합니다.", "From each surviving group, secretly choose the base or the extension unit.")],
    ["go", "DEPLOY", t("결과가 양측 테크트리에 적용되고, 카운트다운 뒤 경기가 시작됩니다.", "Results apply to both tech trees, then a countdown starts the match.")],
  ];

  return (
    <>
      <section className="hm-hero">
        <div className="wrap hm-hero-in">
          <div className="hm-copy">
            <p className="hm-ver">
              <span className="pill">{currentVersion}</span> {t("현재 빌드", "Current build")}
            </p>
            <h1 className="hm-h1">
              <span>{t("밴으로 흔들고,", "Ban to shake it up.")}</span>
              <span>{t("히든 픽으로 완성.", "Hidden-pick to win.")}</span>
            </h1>
            <p className="lede">
              {t(
                "밴과 비공개 선택으로 스타크래프트 II 1대1에 전략 한 층을 더하는 커스텀 모드입니다. 방만 만들면 코어, 옵저버, AI가 모두 준비됩니다.",
                "A StarCraft II 1v1 custom mod that adds a ban phase and secret picks. Create a room and the core, observer, and AI are all included.",
              )}
            </p>
            <div className="hm-cta">
              <Link className="btn btn-pri" href={`/${lang}/guide`}>
                {t("가이드 시작", "Start the guide")}
              </Link>
              <Link className="btn btn-sec" href={`/${lang}/guide#draft`}>
                {t("밴픽 해 보기", "Try the draft")}
              </Link>
            </div>
          </div>
          <div className="hm-shot">
            <Image
              src="/patches/v2.0/draft-summary.jpg"
              alt={t("게임 안의 최종 밴픽 요약 화면. 양쪽의 밴 3개와 선택한 유닛이 보입니다.", "The in-game draft summary showing three bans and the picked units on both sides.")}
              width={1600}
              height={900}
              sizes="(min-width: 980px) 55vw, 100vw"
              loading="eager"
              fetchPriority="high"
            />
          </div>
        </div>
      </section>

      <section className="hm-sec wrap">
        <h2 className="vh">{t("드래프트 3단계", "Draft in three phases")}</h2>
        <ol className="hm-phases">
          {phases.map(([kind, title, text]) => (
            <li key={kind} className={`hm-ph ${kind}`}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {hasMedia(HOME_MEDIA, lang) || process.env.NODE_ENV !== "production" ? (
        <section className="wrap home-media" aria-label={t("게임 화면", "In the game")}>
          <MediaRow ids={HOME_MEDIA} lang={lang} />
        </section>
      ) : null}

      <section className="hm-sec wrap">
        <div className="hm-head">
          <h2 className="h2">{t(`확장 유닛 ${wiki.units.length}종`, `${wiki.units.length} extension units`)}</h2>
          <Link className="lnk" href={`/${lang}/wiki`}>
            {t("전체 수치 보기", "See all stats")}
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        <div className="hm-roster">
          {races.map((r) => (
            <div key={r} className={`hm-race ${r}`}>
              <h3>
                <Link href={`/${lang}/wiki#${r}`}>{d.races[r]}</Link>
              </h3>
              <ul>
                {wiki.units
                  .filter((u) => u.race === r)
                  .map((u) => (
                    <li key={u.id}>
                      <Link className="hm-u" href={`/${lang}/wiki#${u.id}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u.icon} alt="" width={48} height={48} />
                        <span>{name(u)}</span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="hm-sec wrap">
        <h2 className="h2">{t("경기 밖에서도", "Beyond the match")}</h2>
        <div className="hm-feats">
          <Link className="hm-feat wide" href={`/${lang}/replay-analysis`}>
            <Image src="/replay-previews/rorschach.webp" alt="" width={1400} height={610} sizes="(min-width: 980px) 62vw, 100vw" />
            <h3>{t("리플레이 분석", "Replay analysis")}</h3>
            <p>{t("리플레이를 올리면 AI가 밴픽과 플레이를 분석하고, 경기를 3D 지도에서 되감아 볼 수 있습니다.", "Upload a replay: the AI analyses your draft and play, and you can rewind the game on a 3D map.")}</p>
          </Link>
          <Link className="hm-feat" href={`/${lang}/workshop`}>
            <Image src="/workshop/preview.jpg" alt="" width={900} height={560} sizes="(min-width: 980px) 38vw, 100vw" />
            <h3>{d.nav.workshop}</h3>
            <p>{t("크루시오 공성 전차를 부품 단위로 조립하고 도색합니다. 팬 제작 프로토타입입니다.", "Assemble and paint a Crucio Siege Tank part by part. A fan-made prototype.")}</p>
          </Link>
          <Link className="hm-feat third" href={`/${lang}/ai`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-optimised static file */}
            <img className="hm-emblem" src="/brand/site/ai-emblem.webp" alt="" width={223} height={192} />
            <h3>BPM AI</h3>
            <p>{t("직접 학습한 AI가 세 종족을 모두 플레이합니다. 쉬움부터 챌린저까지 5단계입니다.", "Our own AI plays all three races, in five difficulties from Easy to Challenger.")}</p>
          </Link>
          <Link className="hm-feat third" href={`/${lang}/guide#observer`}>
            <h3>{t("옵저버", "Observers")}</h3>
            <p>{t("관전자 슬롯으로 입장하면 전용 밴픽 오버레이와 경기 중계 HUD가 자동으로 켜집니다.", "Join an Observer slot and the draft overlay and broadcast HUD turn on automatically.")}</p>
          </Link>
          <Link className="hm-feat third" href={`/${lang}/guide`}>
            <h3>{t("편의성 모드", "Convenience Mode")}</h3>
            {lang === "ko" ? (
              <ul>
                {site.convenience.slice(0, 4).map((c) => (
                  <li key={c.title}>{c.title}</li>
                ))}
              </ul>
            ) : (
              <p>An optional HUD for supply, production, upgrades and research. The host can switch it off in the lobby.</p>
            )}
          </Link>
        </div>
      </section>

      <section className="hm-sec wrap hm-news" id="news">
        <Link className="hm-latest bracket" href={`/${lang}/patches/${latest.version}`}>
          <span className="mono hm-pver">{latest.version}</span>
          <h2>{latest.title}</h2>
          <p className="lede">{latest.summary}</p>
          <span className="lnk">
            {t("전체 변경 보기", "See every change")}
            <ArrowRight size={16} aria-hidden />
          </span>
        </Link>
        <div className="hm-older">
          <div className="hm-head">
            <h2 className="h2">{t("지난 패치", "Earlier patches")}</h2>
            <Link className="lnk" href={`/${lang}/patches`}>
              {t("패치 노트", "Patch notes")}
              <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
          {older.map((p) => (
            <Link key={p.version} className="hm-nrow" href={`/${lang}/patches/${p.version}`}>
              <span className="mono">{p.version}</span>
              <span>{p.title}</span>
              <span className="mono mute">{p.date ?? d.patches.dateTbd}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

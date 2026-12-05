import { getAdminInfo } from "@/lib/admin";
import {
  getAllMatches,
  getCompetitions,
  getRoster,
  getFullRoster,
  getAllTeams,
  getLastMatch,
  getVoters,
  getLineupForMatch,
  getFirstTeam,
  getReferees,
  getCoaches,
  getAdmins,
  getCreditHelpers,
  getCustomIcons,
  getAwardData,
  getSeasonSlotCounts,
} from "@/lib/queries";
import { createServiceClient } from "@/lib/supabase/service";
import CreateMatchForm from "./CreateMatchForm";
import MatchAdminRow from "./MatchAdminRow";
import AdminsManager from "./AdminsManager";
import RosterManager from "./RosterManager";
import VotersManager from "./VotersManager";
import ClubSettings from "./ClubSettings";
import StaffManager from "./StaffManager";
import AdminTabs from "./AdminTabs";
import IconsManager from "./IconsManager";
import AwardManager from "./AwardManager";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await getAdminInfo();

  if (!admin) {
    return (
      <div className="px-4 md:px-12 py-12 max-w-lg mx-auto text-center">
        <h1 className="font-display text-2xl text-ivory mb-3">Адмін-панель</h1>
        <p className="text-sm text-muted">
          Увійди через Telegram (кнопка зверху) — якщо твій акаунт має
          права адміна, панель зʼявиться тут автоматично.
        </p>
      </div>
    );
  }

  const [matches, competitions, roster, fullRoster, teams, lastMatch, voters, team, referees, coaches, admins, helpers, icons] =
    await Promise.all([
      getAllMatches(),
      getCompetitions(),
      getRoster("first_team"),
      getFullRoster(),
      getAllTeams(),
      getLastMatch(),
      getVoters(),
      getFirstTeam(),
      getReferees(),
      getCoaches(),
      getAdmins(),
      getCreditHelpers(),
      getCustomIcons(),
    ]);

  const award = await getAwardData();
  const { data: ballotRows } = await createServiceClient()
    .from("award_ballots")
    .select("id, voter_id, is_valid, created_at")
    .order("created_at", { ascending: false });

  // Порядок у списку матчів (зверху вниз):
  //  1) актуальний матч — спершу той, де йде голосування, далі найближчий майбутній;
  //  2) майбутні — найближчі першими;
  //  3) зіграні — найновіші першими.
  const nowTs = Date.now();
  const isLive = (m: any) => m.status === "voting_open" && !m.is_cancelled;
  const isUpcoming = (m: any) =>
    m.status === "scheduled" && !m.is_cancelled && new Date(m.match_date).getTime() > nowTs;
  const orderedMatches = [...matches].sort((a: any, b: any) => {
    const rank = (m: any) => (isLive(m) ? 0 : isUpcoming(m) ? 1 : 2);
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 2) return +new Date(b.match_date) - +new Date(a.match_date);
    return +new Date(a.match_date) - +new Date(b.match_date);
  });
  // Актуальний = перший у списку; решта зіграних і майбутніх ховається в згортку.
  const activeMatch = orderedMatches[0] ?? null;
  const restMatches = orderedMatches.slice(1);
  const upcomingRest = restMatches.filter((m: any) => isUpcoming(m) || isLive(m));
  const playedRest = restMatches.filter((m: any) => !isUpcoming(m) && !isLive(m));

  // Склад тягнемо лише для матчів, які справді рендеряться (актуальний +
  // зіграні розгортаються, але їх все одно треба намалювати), проте БЕЗ
  // доп-запитів на кожен із сотні запланованих матчів — це і гальмувало
  // сторінку на 5+ секунд.
  const needsLineup = orderedMatches.filter((m: any) => isLive(m) || m.status !== "scheduled");
  const [lineups, seasonSlots] = await Promise.all([
    Promise.all(needsLineup.map((m: any) => getLineupForMatch(m.id))),
    getSeasonSlotCounts(),
  ]);
  const lineupsByMatch = new Map<string, any>();
  needsLineup.forEach((m: any, i: number) => lineupsByMatch.set(m.id, lineups[i]));

  const row = (m: any, open: boolean) => (
    <MatchAdminRow
      key={m.id}
      match={m}
      roster={roster}
      existingLineup={lineupsByMatch.get(m.id)}
      competitions={competitions}
      referees={referees}
      coaches={coaches}
      seasonSlots={seasonSlots}
      defaultOpen={open}
    />
  );

  const matchesContent = (
    <>
      <section className="mb-8">
        <details className="rounded-xl border border-white/5 bg-panel/40 px-4 py-3">
          <summary className="cursor-pointer select-none text-sm text-ivory">Створити матч</summary>
          <div className="mt-4">
            <CreateMatchForm competitions={competitions} lastMatch={lastMatch} referees={referees} coaches={coaches} />
          </div>
        </details>
      </section>

      <section>
        <h2 className="font-display text-lg text-ivory mb-3">Актуальний матч</h2>
        {activeMatch ? row(activeMatch, true) : <p className="text-sm text-muted">Матчів ще немає.</p>}
      </section>

      {upcomingRest.length > 0 && (
        <section className="mt-8">
          <details className="rounded-xl border border-white/5 bg-panel/40">
            <summary className="cursor-pointer select-none px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-ivory">Майбутні матчі</span>
              <span className="text-[11px] text-muted">{upcomingRest.length}</span>
            </summary>
            <div className="flex flex-col gap-3 px-3 pb-3">{upcomingRest.map((m: any) => row(m, false))}</div>
          </details>
        </section>
      )}

      {playedRest.length > 0 && (
        <section className="mt-4">
          <details className="rounded-xl border border-white/5 bg-panel/40">
            <summary className="cursor-pointer select-none px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-ivory">Зіграні матчі</span>
              <span className="text-[11px] text-muted">{playedRest.length}</span>
            </summary>
            <div className="flex flex-col gap-3 px-3 pb-3">{playedRest.map((m: any) => row(m, false))}</div>
          </details>
        </section>
      )}
    </>
  );

  const tabs = [
    { key: "matches", label: "Матчі", content: matchesContent },
    { key: "roster", label: "Гравці", content: <RosterManager roster={fullRoster} teams={teams} /> },
    { key: "voters", label: "Фанати", content: <VotersManager voters={voters} /> },
    { key: "club", label: "Клуб", content: team && <ClubSettings team={team} /> },
    {
      key: "award",
      label: "Підвал Д'ор",
      content: award.settings ? <AwardManager data={award} voters={voters as any[]} ballots={(ballotRows ?? []) as any[]} /> : null,
    },
    { key: "icons", label: "Іконки", content: <IconsManager icons={icons} /> },
    { key: "staff", label: "Персонал", content: <StaffManager referees={referees} coaches={coaches} /> },
    { key: "admins", label: "Адміни", content: <AdminsManager admins={admins} helpers={helpers} isOwnerViewer={admin.role === "owner"} /> },
  ];

  return (
    <div className="px-4 md:px-12 py-8 pb-24 max-w-5xl mx-auto">
      <div className="eyebrow mb-1">Панель адміна · {admin.role === "owner" ? "власник" : "адмін"}</div>
      <h1 className="font-display text-3xl text-ivory mb-8">Адмінка</h1>
      <AdminTabs tabs={tabs} />
    </div>
  );
}

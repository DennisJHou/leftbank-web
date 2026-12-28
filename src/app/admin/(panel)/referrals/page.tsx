import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { query } from "@/lib/db";
import { HELPFUL_LABEL, REFERRAL_STATUS_LABEL, VISITOR_IDENTITY_LABEL, type ReferralStatus } from "@/lib/constants";
import { fmtDate, PageTitle, Stat, Table, Td, Th } from "../../ui";
import { updateReferral } from "../../actions";

export const metadata = { title: "轉介與回饋" };

const STATUSES: (ReferralStatus | "")[] = ["", "new", "referred", "declined", "closed"];

export default async function ReferralsAdmin({ searchParams }: PageProps<"/admin/referrals">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as ReferralStatus) ? (sp.status as ReferralStatus) : "";

  const [referrals, subs, feedback, comments] = await Promise.all([
    query<{
      id: string; name: string; identity: string; email: string; question: string;
      status: ReferralStatus; note: string | null; created_at: Date; alumni: string; alumni_id: string;
    }>(
      `select r.id, r.name, r.identity, r.email, r.question, r.status, r.note, r.created_at, a.name as alumni, a.id as alumni_id
         from referral_requests r join users a on a.id = r.alumni_id
        where ($1 = '' or r.status = $1)
        order by (r.status = 'new') desc, r.created_at desc limit 500`,
      [status],
    ),
    query<{ n: number }>("select count(*)::int as n from subscribers"),
    query<{ identity: string; helpful: string | null; n: number }>(
      "select identity, helpful, count(*)::int as n from story_feedback group by identity, helpful",
    ),
    query<{ identity: string; comment: string; created_at: Date; alumni: string }>(
      `select f.identity, f.comment, f.created_at, a.name as alumni
         from story_feedback f join users a on a.id = f.alumni_id
        where f.comment is not null order by f.created_at desc limit 30`,
    ),
  ]);
  const yes = feedback.filter((f) => f.helpful === "yes").reduce((t, f) => t + f.n, 0);
  const total = feedback.reduce((t, f) => t + f.n, 0);

  return (
    <>
      <PageTitle title="轉介與回饋" lead="訪客想認識系友時送出的申請。審核後由團隊自行聯繫系友，系友的聯絡方式不會給訪客。" />
      <div className="mb-10 grid gap-4 sm:grid-cols-3">
        <Stat label="Email 訂閱" value={subs[0]?.n ?? 0} />
        <Stat label="文章回饋" value={total} />
        <Stat label="覺得有幫助" value={total ? `${Math.round((yes / total) * 100)}%` : "—"} />
      </div>

      <div className="tabs mb-6">
        {STATUSES.map((s) => (
          <Link key={s || "all"} href={s ? `/admin/referrals?status=${s}` : "/admin/referrals"} aria-current={status === s} className="tab">
            {s ? REFERRAL_STATUS_LABEL[s] : "全部"}
          </Link>
        ))}
      </div>

      {referrals.length === 0 ? (
        <p className="card p-8 text-center text-meta text-ash">沒有符合的申請。</p>
      ) : (
        <Table>
          <thead>
            <tr><Th>送出</Th><Th>申請人</Th><Th>想問的系友與問題</Th><Th>處理</Th></tr>
          </thead>
          <tbody>
            {referrals.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-note">{fmtDate(r.created_at)}</Td>
                <Td>
                  <p>{r.name}</p>
                  <p className="text-note text-ash">{r.identity}</p>
                  <a href={`mailto:${r.email}`} className="text-note hover:underline">{r.email}</a>
                </Td>
                <Td>
                  <a href={`/alumni/${r.alumni_id}`} target="_blank" className="font-medium hover:underline">{r.alumni}</a>
                  <p className="mt-1 whitespace-pre-line text-note text-stone">{r.question}</p>
                </Td>
                <Td>
                  <form action={updateReferral} className="space-y-2">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} aria-label="狀態" className="input min-h-10 py-1">
                      {STATUSES.filter(Boolean).map((s) => (
                        <option key={s} value={s}>{REFERRAL_STATUS_LABEL[s as ReferralStatus]}</option>
                      ))}
                    </select>
                    <input name="note" defaultValue={r.note ?? ""} maxLength={500} placeholder="備註" aria-label="備註" className="input min-h-10 py-1" />
                    <button type="submit" className="btn btn-sm">儲存</button>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <h2 className="h-section mt-16">最近的短評</h2>
      {comments.length === 0 ? (
        <p className="mt-4 text-meta text-ash">還沒有短評。</p>
      ) : (
        <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
          {comments.map((c, i) => (
            <li key={i} className="py-3 text-meta">
              <p className="whitespace-pre-line">{c.comment}</p>
              <p className="mt-1 text-note text-ash">
                {c.alumni} · {VISITOR_IDENTITY_LABEL[c.identity as keyof typeof VISITOR_IDENTITY_LABEL] ?? c.identity} · {fmtDate(c.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-note text-ash">
        回饋選項：{Object.values(HELPFUL_LABEL).join("、")}。
      </p>
    </>
  );
}

"use client";

import { useActionState } from "react";
import { sendReferralRequest, sendStoryFeedback, subscribeNewsletter } from "@/app/actions/visitor";
import { FormMessage, SubmitButton } from "@/components/forms";
import { HELPFUL_LABEL, VISITOR_IDENTITY_LABEL } from "@/lib/constants";

/** 機器人才會填的欄位，人看不到 */
function Honeypot() {
  return (
    <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>
        網站
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

export function FeedbackForm({ alumniId }: { alumniId: string }) {
  const [state, action] = useActionState(sendStoryFeedback, undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="relative space-y-6">
      <input type="hidden" name="alumni_id" value={alumniId} />
      <Honeypot />
      <fieldset>
        <legend className="field-label">你是</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(VISITOR_IDENTITY_LABEL).map(([v, label]) => (
            <label key={v} className="chip">
              <input type="radio" name="identity" value={v} required className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="field-label">這篇對你有幫助嗎？</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(HELPFUL_LABEL).map(([v, label]) => (
            <label key={v} className="chip">
              <input type="radio" name="helpful" value={v} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="field-label" htmlFor="fb-comment">最受啟發的一句話（選填）</label>
        <textarea id="fb-comment" name="comment" rows={2} maxLength={300} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn" pending="送出中…">送出回饋</SubmitButton>
    </form>
  );
}

export function ReferralForm({ alumniId, alumniName }: { alumniId: string; alumniName: string }) {
  const [state, action] = useActionState(sendReferralRequest, undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="relative space-y-6">
      <input type="hidden" name="alumni_id" value={alumniId} />
      <Honeypot />
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="rf-name">姓名</label>
          <input id="rf-name" name="name" required maxLength={50} autoComplete="name" className="input" />
        </div>
        <div>
          <label className="field-label" htmlFor="rf-identity">系級／身分</label>
          <input id="rf-identity" name="identity" required maxLength={60} placeholder="例如：心理系 114 級、高三" className="input" />
        </div>
      </div>
      <div>
        <label className="field-label" htmlFor="rf-email">聯絡信箱</label>
        <input id="rf-email" name="email" type="email" required maxLength={200} autoComplete="email" className="input" />
      </div>
      <div>
        <label className="field-label" htmlFor="rf-question">想請教{alumniName}的問題</label>
        <textarea id="rf-question" name="question" rows={4} required minLength={10} maxLength={600} className="input" />
      </div>
      <p className="text-note text-ash">團隊審核後才會轉介，系友的聯絡方式不會公開。</p>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary" pending="送出中…">送出</SubmitButton>
    </form>
  );
}

export function SubscribeForm() {
  const [state, action] = useActionState(subscribeNewsletter, undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="relative">
      <Honeypot />
      <label className="field-label" htmlFor="sub-email">Email</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input id="sub-email" name="email" type="email" required maxLength={200} autoComplete="email" className="input sm:max-w-sm" />
        <SubmitButton className="btn" pending="送出中…">訂閱</SubmitButton>
      </div>
      <div className="mt-3"><FormMessage state={state} /></div>
    </form>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmail } from "@/app/actions/auth";
import { FormMessage, SubmitButton } from "@/components/forms";

export function TokenForm({ token, askPassword }: { token: string; askPassword: boolean }) {
  const [state, action] = useActionState(confirmEmail, undefined);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      {(askPassword || state?.needPassword) && (
        <div>
          <label htmlFor="password" className="field-label">註冊時設定的密碼</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
          <p className="mt-2 text-note text-ash">你現在用的瀏覽器和註冊時不同，請輸入密碼確認是你本人。</p>
        </div>
      )}
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full" pending="驗證中…">完成驗證並登入</SubmitButton>
      {state?.error && (
        <p className="text-center text-meta">
          <Link href="/signup/check-email" className="link">重新寄送驗證信</Link>
        </p>
      )}
    </form>
  );
}

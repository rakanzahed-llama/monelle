/** The invitation email. The subject stays neutral: someone else may see her inbox. */
export const INVITE_DAYS = 14
const SITE = 'https://monelle.app'

/** @param {string} token */
export function inviteEmail(token) {
  const join = `${SITE}/signup?invite=${token}`
  const leave = `${SITE}/early-access?leave=${token}`
  const p = (html, small) => `<p style="margin:0 0 ${small ? 12 : 16}px;${small ? 'font-size:14px;color:#75655E;' : ''}">${html}</p>`
  const again = `This link is just for you and works for ${INVITE_DAYS} days. After that, you can join the list again at monelle.app/early-access.`
  return {
    subject: 'Your invitation is ready',
    text: `It’s your turn.\n\nYour place in Monelle is ready. Setting up is free, and you can go at your own pace.\n\nCreate your account:\n${join}\n\nIt works on your phone or computer. There’s nothing to download.\n\n${again}\n\nDon’t want emails from us? Leave the list:\n${leave}\n\nWe will never ask for your password by email.`,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>Your invitation is ready</title></head>
<body style="margin:0;padding:0;background:#FBF5EF;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF5EF;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:26px;"><tr><td style="padding:32px 28px;font-family:Helvetica,Arial,sans-serif;color:#3A2E2B;font-size:16px;line-height:1.55;">
<p style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:#4E7A62;">Monelle</p>
<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:27px;line-height:1.25;color:#3A2E2B;">It’s your turn.</h1>
${p('Your place in Monelle is ready. Setting up is free, and you can go at your own pace.')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="background:#4E7A62;border-radius:99px;"><a href="${join}" style="display:inline-block;padding:15px 28px;font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">Create my account</a></td></tr></table>
${p('It works on your phone or computer. There’s nothing to download.')}
${p(again, true)}
${p(`If the button doesn’t work, copy this link into your browser:<br><a href="${join}" style="color:#4E7A62;word-break:break-all;">${join}</a>`, true)}
${p(`Don’t want emails from us? <a href="${leave}" style="color:#4E7A62;">Leave the list</a>`, true)}
</td></tr></table>
<p style="margin:20px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#75655E;">Sent by Monelle &middot; monelle.app<br>We will never ask for your password by email.</p>
</td></tr></table>
</body>
</html>`,
  }
}

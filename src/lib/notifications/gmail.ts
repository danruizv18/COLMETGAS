import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
  auth: {
    user: process.env.GMAIL_USER?.trim(),
    pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, ''),
  },
})

export async function sendEmail(opts: {
  to: string
  subject: string
  body: string
}): Promise<void> {
  const fromUser = process.env.GMAIL_USER?.trim()

  await transporter.sendMail({
    from: fromUser ? `"COLMETGAS INGENIERÍA SAS" <${fromUser}>` : 'notificaciones@colmetgasingenieria.com',
    replyTo: fromUser || 'notificaciones@colmetgasingenieria.com',
    to: opts.to,
    subject: opts.subject,
    text: opts.body,
  })
}

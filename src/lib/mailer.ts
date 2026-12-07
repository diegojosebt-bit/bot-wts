import nodemailer from "nodemailer";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createTransporter() {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    throw new Error(
      "Configuración SMTP incompleta: define SMTP_USER y SMTP_PASS en las variables de entorno."
    );
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });
}

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetUrl: string
): Promise<void> {
  const transporter = createTransporter();
  const safeName = escapeHtml(name || "Usuario");
  const safeUrl = escapeHtml(resetUrl);
  const fromAddress = process.env.SMTP_FROM || `"BOT WTS · Tu App Ideal" <${process.env.SMTP_USER}>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Restablecer contraseña — BOT WTS</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#2563EB 0%,#1A5FAD 100%);padding:28px 32px;text-align:center;">
              <div style="font-size:22px;font-weight:800;letter-spacing:-0.3px;color:#ffffff;">BOT WTS</div>
              <div style="font-size:12px;color:#dbeafe;margin-top:4px;">Tu App Ideal · CRM y Asistente WhatsApp IA</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:700;color:#0f172a;">Restablece tu contraseña</h1>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">
                Hola <strong>${safeName}</strong>, recibimos una solicitud para cambiar la contraseña de tu cuenta en <strong>BOT WTS</strong>.
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#334155;">
                Haz clic en el siguiente botón para elegir una nueva contraseña. Este enlace es personal y <strong>válido únicamente por 30 minutos</strong>:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding:4px 0 24px 0;">
                    <a href="${safeUrl}" target="_blank" rel="noreferrer" style="display:inline-block;background-color:#2563EB;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:13px 28px;border-radius:10px;">
                      Restablecer contraseña
                    </a>
                  </td>
                </tr>
              </table>
              <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:20px;">
                <p style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:#475569;">¿El botón no funciona? Copia y pega este enlace:</p>
                <p style="margin:0;font-size:11px;word-break:break-all;color:#2563EB;">${safeUrl}</p>
              </div>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
                Si no solicitaste restablecer tu contraseña, puedes ignorar este mensaje con total tranquilidad. Tu clave actual permanecerá segura.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 32px;text-align:center;font-size:11px;color:#94a3b8;">
              Enviado automáticamente por <strong>BOT WTS</strong> · <a href="https://tuappideal.store" style="color:#2563EB;text-decoration:none;">tuappideal.store</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Hola ${name || "Usuario"},`,
    "",
    "Recibimos una solicitud para restablecer tu contraseña en BOT WTS (Tu App Ideal).",
    "Abre el siguiente enlace (válido por 30 minutos):",
    resetUrl,
    "",
    "Si no solicitaste este cambio, ignora este mensaje.",
  ].join("\n");

  await transporter.sendMail({
    from: fromAddress,
    to,
    subject: "Restablece tu contraseña — BOT WTS",
    text,
    html,
  });
}

/** Plain-language cause and fix for the WhatsApp errors people actually meet when sending. No imports: used by client and server. */
export interface MetaHelp { title: string; steps: string[] }

const HELP: Record<number, MetaHelp> = {
  131030: {
    title: "This is a Meta test number, so it can only message numbers you have verified",
    steps: [
      "Open Meta for Developers → your app → WhatsApp → API Setup.",
      "Under “To”, choose Manage phone number list and add the recipient (up to 5 numbers).",
      "Enter the code that arrives on that phone's WhatsApp, then send again.",
      "To message any customer, connect a real business number in Settings → WhatsApp.",
    ],
  },
  190: { title: "The access token has expired or is invalid", steps: ["Create a permanent System User token in Meta Business Settings.", "Save it in Settings → WhatsApp → Update token."] },
  131042: { title: "Meta needs a payment method", steps: ["Add one in WhatsApp Manager → Overview → Add payment method."] },
  131026: { title: "This number can't receive the message", steps: ["Check the number and country code.", "The person may not have WhatsApp, or may need to update it."] },
  131047: { title: "More than 24 hours since the customer's last message", steps: ["Send an approved template instead of a normal message."] },
  131049: { title: "Meta held this marketing message back", steps: ["The person has received many marketing messages lately. Try again later."] },
  131050: { title: "This person stopped marketing messages from you", steps: ["Don't resend. They can turn them back on in WhatsApp."] },
  131056: { title: "Too many messages to this number in a short time", steps: ["Wait a few minutes, then try again."] },
  130429: { title: "Sending too fast", steps: ["Wait a minute, then try again."] },
  132000: { title: "The number of variables doesn't match the template", steps: ["Sync templates from Meta, choose the template again and fill in every variable."] },
  132001: { title: "Meta can't find this template in this language", steps: ["Sync templates from Meta and choose it again.", "Check that it belongs to the same WhatsApp Business Account as this number."] },
  132015: { title: "This template is paused by Meta", steps: ["Edit it to improve quality, or use another template."] },
  133010: { title: "This number isn't registered on WhatsApp Cloud API", steps: ["Register it in WhatsApp Manager, or connect it again."] },
  131031: { title: "Meta has restricted this WhatsApp account", steps: ["Check Account quality in Meta Business Support Home."] },
  10: { title: "Meta permission is missing", steps: ["Give the token whatsapp_business_messaging and whatsapp_business_management."] },
};

export function metaHelp(body: unknown): MetaHelp | null {
  const code = Number((body as { error?: { code?: unknown } } | null)?.error?.code);
  return HELP[code] ?? (code >= 200 && code <= 299 ? HELP[10] : null);
}

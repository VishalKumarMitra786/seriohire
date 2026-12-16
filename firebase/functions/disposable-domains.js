'use strict';
// R16: well-known disposable / temporary email providers. People using these get no welcome credits (they can still sign in and use the site).
// Curated, lowercase, domains only (no personal addresses). Matching also covers sub-domains, so sub.mailinator.com is blocked.
const DOMAINS = new Set(`
mailinator.com mailinator.net mailinator2.com mailinater.com notmailinator.com reallymymail.com sogetthis.com spamherelots.com thisisnotmyrealemail.com
guerrillamail.com guerrillamail.net guerrillamail.org guerrillamail.biz guerrillamail.de guerrillamailblock.com sharklasers.com grr.la pokemail.net spam4.me
10minutemail.com 10minutemail.net 10minutemail.org 10minutemail.co.uk 10minutemail.de 10minemail.com 20minutemail.com 20minutemail.it 30minutemail.com
tempmail.com tempmail.net tempmail.org tempmail.io tempmail.dev tempmail.email tempmail.plus tempmailo.com temp-mail.org temp-mail.io temp-mail.ru tempmailaddress.com tempm.com tempinbox.com tempemail.net tempemail.com tempr.email
yopmail.com yopmail.net yopmail.fr cool.fr.nf jetable.fr.nf nospam.ze.tc nomail.xl.cx mega.zik.dj speed.1s.fr courriel.fr.nf moncourrier.fr.nf monemail.fr.nf monmail.fr.nf
trashmail.com trashmail.net trashmail.org trashmail.de trashmail.at trashmail.io trashmail.me trash-mail.com trash-mail.de trashmail.ws
getnada.com nada.email nada.ltd abyssmail.com boximail.com clrmail.com dropjar.com getairmail.com givmail.com inboxbear.com robot-mail.com tafmail.com vomoto.com zetmail.com
dispostable.com maildrop.cc maildrop.cf maildrop.ga maildrop.gq maildrop.ml throwawaymail.com throwam.com throwaway.email fakeinbox.com fakemail.net fakemailgenerator.com
mailnesia.com mailcatch.com mailnull.com mailtemp.info mailtothis.com mailzilla.com mailforspam.com mail-temp.com mail-temporaire.fr mailmetrash.com mailsac.com mailmoat.com mailexpire.com mailfreeonline.com
spambox.us spambog.com spambog.de spambog.ru spamex.com spamfree24.org spamgourmet.com spamhole.com spamify.com spaml.com spamobox.com spamspot.com spamthis.co.uk
discard.email discardmail.com discardmail.de dropmail.me emailondeck.com email-fake.com emailfake.com emailtemporanea.com emailtemporanea.net emailtemporario.com.br emailsensei.com emailthe.net
moakt.com moakt.cc moakt.ws tmailor.com tmail.ws tmails.net tmpmail.net tmpmail.org tmpeml.com tmpbox.net
33mail.com anonbox.net anonymbox.com antispam24.de binkmail.com bobmail.info bccto.me burnermail.io burner.kiwi byom.de
cuvox.de dayrep.com einrot.com fleckens.hu gustr.com jourrapide.com rhyta.com superrito.com teleworm.us armyspy.com
deadaddress.com despam.it devnullmail.com disposableaddress.com disposableemailaddresses.com disposableinbox.com dispomail.eu e4ward.com
eyepaste.com filzmail.com fastacura.com fakemailz.com flyspam.com get2mail.fr getonemail.com great-host.in haltospam.com
harakirimail.com hidemail.de hulapla.de incognitomail.com incognitomail.net inboxalias.com inboxkitten.com instant-mail.de jetable.org jnxjn.com
kasmail.com killmail.com kulturbetrieb.info kurzepost.de letthemeatspam.com lifebyfood.com lookugly.com lortemail.dk lroid.com
meltmail.com messagebeamer.de mintemail.com mohmal.com mt2014.com mytemp.email mytempemail.com mytrashmail.com nepwk.com netmails.net
no-spam.ws nobulk.com noclickemail.com nogmailspam.info nowmymail.com objectmail.com onewaymail.com pjjkp.com plexolan.de
privacy.net privatdemail.net proxymail.eu putthisinyourspamdatabase.com quickinbox.com rcpt.at recode.me regbypass.com safetymail.info
sendspamhere.com sharedmailbox.org shieldedmail.com shitmail.me skeefmail.com slopsbox.com smellfear.com snakemail.com sneakemail.com
sofort-mail.de sogetthis.com soodonims.com spoofmail.de supermailer.jp suremail.info teewars.org thankyou2010.com thecloudindex.com
tilien.com tradermail.info trbvm.com turual.com twinmail.de tyldd.com uggsrock.com upliftnow.com uplipht.com venompen.com veryrealemail.com
vidchart.com viditag.com viewcastmedia.com wegwerfmail.de wegwerfmail.net wegwerfmail.org wh4f.org whyspam.me willhackforfood.biz wilemail.com
wuzupmail.net xagloo.com xemaps.com xents.com xmaily.com xoxy.net yepmail.net yuurok.com zehnminutenmail.de zippymail.info zoemail.org
`.split(/\s+/).filter(Boolean).map((d) => d.toLowerCase()));

// True when the email's domain, or any parent domain of it, is on the list. Expects a normalised or raw address; case-insensitive.
function isDisposableEmail(email) {
  const e = String(email || '').trim().toLowerCase(); const at = e.lastIndexOf('@'); if (at < 1) return false;
  const parts = e.slice(at + 1).replace(/\.$/, '').split('.').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) if (DOMAINS.has(parts.slice(i).join('.'))) return true;
  return false;
}
module.exports = { DOMAINS, isDisposableEmail };

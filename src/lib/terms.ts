// Responder Acknowledgment shown on first open (and again whenever TERMS_VERSION changes).
// DRAFT — written to sound right for the beta; a lawyer will review and replace this text before release.
// Bump TERMS_VERSION whenever the wording changes in a way people must agree to again.
import { getSetup, setSetup } from './setup';

export const TERMS_VERSION = 'beta-1';
export const TERMS_TITLE = 'Responder Acknowledgment and Limitation of Use';

export const TERMS: { h: string; p: string }[] = [
  { h: '1. Reference aid only',
    p: 'FULLCHARGE is a reference tool. It displays information drawn from the Emergency Response Guidebook (ERG) and from vehicle and battery manufacturers\' emergency response guides and rescue sheets. It is not a substitute for training, certification, your agency\'s policies and procedures, the incident command system, a proper size-up, or the judgment of the officer in charge.' },
  { h: '2. You must verify on scene',
    p: 'Vehicles differ by model year, trim, market, aftermarket changes and damage. Before cutting, disabling, lifting, stabilizing or committing personnel, you must confirm the vehicle and its hazards by direct observation, including peel-and-peek and trim inspection, badges, labels, placards and other methods your training requires. Do not cut or disable a vehicle based on this app alone.' },
  { h: '3. Identification can be wrong',
    p: 'Camera, VIN and voice identification are automated and may be incorrect. A likelihood percentage is an estimate, not a guarantee. You are responsible for confirming the identification before acting on it.' },
  { h: '4. Information may be incomplete or out of date',
    p: 'Manufacturers revise their guides, and copies stored on this device for offline use may not reflect the latest version. Some vehicles and batteries may be missing. Isolation distances and map zones are planning estimates based on the ERG; they do not replace monitoring, metering or the incident commander\'s decisions.' },
  { h: '5. Your agency controls',
    p: 'If anything in this app conflicts with your agency\'s policies, training, orders from the incident commander, or the manufacturer\'s instructions, those control.' },
  { h: '6. Not dispatch or accountability',
    p: 'This app does not dispatch, track or account for personnel. Shared scenes and app check-ins are informational only and are not dispatch, CAD, Tablet Command or accountability data. Always use your agency\'s official systems.' },
  { h: '7. Beta software',
    p: 'This is pre-release software provided for testing. It may contain errors, change without notice, or be unavailable, including when there is no signal or the device is damaged, out of power or out of date.' },
  { h: '8. No warranty; limitation of liability',
    p: 'FULLCHARGE is provided "as is" and "as available," without warranties of any kind, express or implied, including accuracy, completeness, merchantability and fitness for a particular purpose. To the fullest extent permitted by law, FULLCHARGE and its developers are not liable for any injury, death, property damage or other loss arising from use of, or reliance on, this app. You use it at your own risk.' },
  { h: '9. Trademarks',
    p: 'Vehicle and battery names, logos and documents belong to their respective owners. Their appearance in this app does not mean any manufacturer is affiliated with or endorses FULLCHARGE.' },
];

export const AGREE_LINE = 'I am a trained emergency responder, or I am working under the supervision of one. I have read and understand this acknowledgment. I will use FULLCHARGE only as a guide, and I will verify on scene and follow my agency\'s policies.';

export async function termsAccepted(): Promise<boolean> {
  return (await getSetup()).termsVersion === TERMS_VERSION;
}
export async function acceptTerms() {
  await setSetup({ termsVersion: TERMS_VERSION, termsAt: Date.now() });
}

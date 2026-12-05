import React, { useEffect, useState } from 'react';
import { ShieldAlert, CheckSquare, Square, ExternalLink, Lock, LogOut } from 'lucide-react';

export const LEGAL_AGREEMENT_STORAGE_KEY = 'mindhive_legal_agreement_v1';
export const LEGAL_AGREEMENT_VERSION = '2026-12-04-v2.0';
export const LEGAL_REVOKED_EVENT = 'mindhive-legal-agreement-revoked';

export interface LegalAgreementRecord {
  version: string;
  acceptedAt: string;
}

export function getStoredLegalAgreement(): LegalAgreementRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LEGAL_AGREEMENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LegalAgreementRecord>;
    if (
      parsed &&
      parsed.version === LEGAL_AGREEMENT_VERSION &&
      typeof parsed.acceptedAt === 'string' &&
      parsed.acceptedAt.length > 0
    ) {
      return {
        version: parsed.version,
        acceptedAt: parsed.acceptedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLegalAgreement(): LegalAgreementRecord {
  const record: LegalAgreementRecord = {
    version: LEGAL_AGREEMENT_VERSION,
    acceptedAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LEGAL_AGREEMENT_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {
    // Allow session-only acceptance if storage is restricted in private browsing
  }
  return record;
}

export function revokeLegalAgreement(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGAL_AGREEMENT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LEGAL_REVOKED_EVENT));
  }
}

interface LegalAgreementGateProps {
  children: React.ReactNode;
}

export const LegalAgreementGate: React.FC<LegalAgreementGateProps> = ({ children }) => {
  const [accepted, setAccepted] = useState<boolean>(() => getStoredLegalAgreement() !== null);
  const [checkedConsent, setCheckedConsent] = useState(false);
  const [checkedSafety, setCheckedSafety] = useState(false);
  const [checkedTerms, setCheckedTerms] = useState(false);

  useEffect(() => {
    const onRevoked = () => {
      setCheckedConsent(false);
      setCheckedSafety(false);
      setCheckedTerms(false);
      setAccepted(false);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LEGAL_AGREEMENT_STORAGE_KEY) {
        setAccepted(getStoredLegalAgreement() !== null);
      }
    };
    window.addEventListener(LEGAL_REVOKED_EVENT, onRevoked);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LEGAL_REVOKED_EVENT, onRevoked);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  if (accepted) {
    return <>{children}</>;
  }

  const allChecked = checkedConsent && checkedSafety && checkedTerms;

  const handleAccept = () => {
    if (!allChecked) return;
    saveLegalAgreement();
    setAccepted(true);
  };

  const handleDecline = () => {
    window.location.href = 'https://fritbjornlabs.com/';
  };

  return (
    <div
      className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mindhive-legal-gate-title"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                id="mindhive-legal-gate-title"
                className="text-base sm:text-lg font-bold text-slate-100 tracking-tight"
              >
                MindHive Pre-Use Legal &amp; Lawful-Use Agreement
              </h1>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">
                REQUIRED BEFORE USE
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Camera, microphone, GPS, speech transcription, and AI features remain disabled until you review and affirmatively agree below.
            </p>
          </div>
        </div>

        {/* Scrollable Legal Disclosures & Checkboxes */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs leading-relaxed text-slate-300">
          {/* Mandatory Verbatim Third-Party Non-Affiliation Notice */}
          <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Third-Party Non-Affiliation &amp; Disclaimer
            </div>
            <p className="text-[11px] text-slate-300">
              Fritbjörn Labs and MindHive Systems are independent projects and are{' '}
              <strong className="text-white">not</strong> affiliated with, endorsed by, sponsored by, or
              officially associated with <strong className="text-white">Google</strong> (including{' '}
              <strong className="text-white">Gemini</strong> and{' '}
              <strong className="text-white">Gemma</strong>),{' '}
              <strong className="text-white">Ollama</strong>, any{' '}
              <strong className="text-white">CLI</strong> tools or vendors, or any other third-party entity,
              software project, model, or service.
            </p>
            <p className="text-[11px] text-slate-400">
              All third-party trademarks, trade names, and logos belong to their respective owners.
              References to third-party tools, models, or services describe compatibility or user-configured
              integrations only and do not imply any partnership, sponsorship, or warranty by those third
              parties.
            </p>
            <p className="text-[11px] text-slate-400">
              If you download, clone, build, or run this repository, you do so at your own risk and are
              responsible for complying with all applicable third-party licenses, terms, and local laws. This
              software is provided <strong className="text-white">&ldquo;AS IS&rdquo;</strong>, without
              warranties or conditions of any kind, either express or implied.
            </p>
          </div>

          {/* 3 Mandatory Affirmative Checkboxes */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Confirm All Three Required Acknowledgements ({[checkedConsent, checkedSafety, checkedTerms].filter(Boolean).length}/3)
            </div>

            {/* Checkbox 1: Recording Consent, Biometrics & Age */}
            <button
              type="button"
              onClick={() => setCheckedConsent((v) => !v)}
              aria-pressed={checkedConsent}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                checkedConsent
                  ? 'bg-emerald-950/30 border-emerald-500/50 text-slate-100'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
              }`}
            >
              <span className={`mt-0.5 shrink-0 ${checkedConsent ? 'text-emerald-400' : 'text-slate-500'}`}>
                {checkedConsent ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
              </span>
              <span>
                <strong className="text-slate-100 block mb-0.5">
                  1. Lawful Recording Consent, Biometrics &amp; Minimum Age
                </strong>
                I am at least <strong>13 years old</strong> (or <strong>16</strong> in the EEA/UK). I am
                solely responsible for obeying all federal, state, and local wiretapping, two-party/all-party
                recording consent, privacy, biometric (Illinois BIPA, Texas CUBI, GDPR Art. 9), and EU AI Act
                laws. I will <strong>never</strong> use MindHive for covert/unlawful surveillance, stalking,
                facial-recognition databases, or prohibited biometric/emotion monitoring, and I acknowledge I
                am solely the Data Controller and AI Deployer for all media I capture.
              </span>
            </button>

            {/* Checkbox 2: Not 911, Road Safety & No Legal Evidence Guarantee */}
            <button
              type="button"
              onClick={() => setCheckedSafety((v) => !v)}
              aria-pressed={checkedSafety}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                checkedSafety
                  ? 'bg-emerald-950/30 border-emerald-500/50 text-slate-100'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
              }`}
            >
              <span className={`mt-0.5 shrink-0 ${checkedSafety ? 'text-emerald-400' : 'text-slate-500'}`}>
                {checkedSafety ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
              </span>
              <span>
                <strong className="text-slate-100 block mb-0.5">
                  2. Not 911 / Emergency Dispatch, Road Safety &amp; No Evidentiary Guarantee
                </strong>
                I understand that MindHive&rsquo;s Emergency/SOS mode does <strong>NOT</strong> contact 911,
                112, police, fire, or medical dispatch, and MindHive is not fault-tolerant or HIPAA-compliant.
                Fritbjörn Labs makes no guarantee of AI accuracy, browser storage retention against eviction,
                or court/insurance admissibility. If used in a vehicle, I will obey all hands-free and
                distracted-driving laws and configure the device only while safely parked.
              </span>
            </button>

            {/* Checkbox 3: BYOK Costs, License & Privacy Policy */}
            <button
              type="button"
              onClick={() => setCheckedTerms((v) => !v)}
              aria-pressed={checkedTerms}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                checkedTerms
                  ? 'bg-emerald-950/30 border-emerald-500/50 text-slate-100'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
              }`}
            >
              <span className={`mt-0.5 shrink-0 ${checkedTerms ? 'text-emerald-400' : 'text-slate-500'}`}>
                {checkedTerms ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
              </span>
              <span>
                <strong className="text-slate-100 block mb-0.5">
                  3. BYOK Cloud Transfers, API Billing &amp; Apache-2.0 / Legal Acceptance
                </strong>
                I understand that entering my own Google AI Studio key or enabling Firebase / Google Drive
                export transmits data directly from my browser to those third-party providers under their
                terms, and I am solely responsible for API key security, lawful transfer authorization, and
                all provider billing charges. I accept the full{' '}
                <strong className="text-slate-100">Master Legal Notice &amp; Apache-2.0 License</strong> and{' '}
                <strong className="text-slate-100">Privacy Policy</strong> (including &ldquo;AS IS&rdquo;
                warranty disclaimers, limitation of liability, and indemnification).
              </span>
            </button>
          </div>

          {/* Direct Links to Full Documents & Contact */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-[11px] text-slate-400">
            <a
              href="https://fritbjornlabs.com/license.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-cyan-400 hover:underline font-medium"
            >
              <span>Master Legal Notice &amp; Apache-2.0 License</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://fritbjornlabs.com/privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-cyan-400 hover:underline font-medium"
            >
              <span>Privacy Policy &amp; Google Limited Use</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="mailto:fritbjorn@fritbjornlabs.com"
              className="text-amber-300/90 hover:underline"
            >
              fritbjorn@fritbjornlabs.com
            </a>
            <a
              href="https://t.me/fritbjorn_labs"
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-300/90 hover:underline"
            >
              Telegram (@fritbjorn_labs)
            </a>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <button
            type="button"
            onClick={handleDecline}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-semibold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Decline &amp; Exit to fritbjornlabs.com</span>
          </button>

          <button
            type="button"
            disabled={!allChecked}
            onClick={handleAccept}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
              allChecked
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 cursor-pointer'
                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>I Agree &amp; Launch MindHive</span>
          </button>
        </div>
      </div>
    </div>
  );
};

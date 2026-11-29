import React from 'react';
import { Sparkles } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const Footer = () => {
  const { t } = useLanguage();

  return (
    <footer className="footer bg-white border-t border-slate-200 dark:bg-[#111C30] dark:border-white/[0.08] py-8 text-slate-600 dark:text-[#94A3B8] transition-colors">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles size={13} />
            </div>
            <strong className="text-slate-800 dark:text-[#F1F5F9] text-sm font-semibold tracking-tight">
              {t('footer.tagline', {}, 'NagarMitra AI • Intelligent Public Grievance & Municipal Issue Management Platform')}
            </strong>
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] leading-relaxed max-w-2xl">
            {t('footer.motto', {}, 'Cleaner Cities • Faster Action • Stronger Communities • Dynamic SLA Governance • Dual-Evidence Verification')}
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-[#94A3B8] text-center md:text-right flex-shrink-0">
          <span>{t('footer.systemTitle', {}, 'Municipal Administration & Citizen Engagement System')}</span>
          <div className="mt-1 text-blue-600 dark:text-blue-400 font-semibold font-mono text-xs">
            {t('footer.version', {}, 'NagarMitra AI • Intelligent Public Grievance System')}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ErrorBannerProps {
  errors: { row?: number; message: string }[];
  title?: string;
  preservedNotice?: string;
  onDismiss: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  errors,
  title,
  preservedNotice,
  onDismiss,
}) => {
  if (!errors || errors.length === 0) return null;

  return (
    <div
      role="alert"
      className="bg-amber-50/90 dark:bg-amber-500/15 backdrop-blur-md border border-amber-200 dark:border-amber-400/25 dark:border-t-amber-300/30 shadow-sm dark:shadow-xl dark:shadow-black/40 rounded-xl p-4 text-amber-900 dark:text-amber-200"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-amber-950 dark:text-[#F8FAFC]">
              {title || `CSV Validation Issues (${errors.length})`}
            </h3>
            {preservedNotice && (
              <p className="text-xs font-medium text-amber-800 dark:text-amber-200 mt-1">
                {preservedNotice}
              </p>
            )}
            <ul className="list-disc list-inside text-xs space-y-1 mt-2 max-h-32 overflow-y-auto text-amber-800 dark:text-amber-100/90">
              {errors.slice(0, 12).map((err, idx) => (
                <li key={idx}>
                  {err.row ? `Row ${err.row}: ` : ''}
                  {err.message}
                </li>
              ))}
              {errors.length > 12 && (
                <li className="italic">...and {errors.length - 12} more issues.</li>
              )}
            </ul>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss warnings"
          className="text-amber-700 dark:text-amber-300 hover:text-amber-950 dark:hover:text-[#F8FAFC] p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

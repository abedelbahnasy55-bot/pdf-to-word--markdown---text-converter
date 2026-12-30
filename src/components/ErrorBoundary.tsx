import { Component, ErrorInfo, ReactNode } from 'react';
import { ShieldAlert, RefreshCw, Home, ChevronDown } from 'lucide-react';
import { clearBatchSession } from '../utils/historyStorage';

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
  variant?: 'page' | 'inline';
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
  recoveryKey: number;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
    recoveryKey: 0,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error intercepted by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      error: null,
      errorInfo: null,
      recoveryKey: prev.recoveryKey + 1,
    }));
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  private handleResetToHome = async () => {
    try {
      await clearBatchSession();
    } catch (e) {
      console.warn('Could not clear batch session during emergency reset:', e);
    }
    this.setState((prev) => ({
      hasError: false,
      error: null,
      errorInfo: null,
      recoveryKey: prev.recoveryKey + 1,
    }));
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      if (this.props.variant === 'inline') {
        return (
          <div
            className="my-3 p-4 rounded-xl border border-[#DFC99B] dark:border-[#5C4A22] bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A] flex items-center justify-between gap-3 text-xs"
            dir="rtl"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A] shrink-0" />
              <span className="font-semibold truncate">
                تعذر عرض هذه الصفحة منسقةً. يمكنك متابعة القراءة من تبويب «نص خام» أو إعادة المحاولة.
              </span>
            </div>
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-3 py-1 rounded-lg bg-[#7A541C] hover:bg-[#7A541C] text-white font-bold shrink-0 cursor-pointer inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>إعادة العرض</span>
            </button>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#111110] text-[#171614] dark:text-[#F2EFE9] flex items-center justify-center p-4 font-sans transition-colors" dir="rtl">
          <div className="max-w-lg w-full bg-white dark:bg-[#141720] rounded-2xl shadow-lg border border-[#E5E0D8] dark:border-[#2A2825] p-6 sm:p-8 text-center">
            <div className="w-14 h-14 bg-[#FAEEEB] dark:bg-[#2B1714] text-[#9F2B1D] dark:text-[#E68A7C] rounded-2xl flex items-center justify-center mx-auto mb-4 border border-[#E5B8AE] dark:border-[#5C2921]">
              <ShieldAlert className="w-7 h-7" />
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-[#171614] dark:text-[#F2EFE9] mb-2">
              تم حماية الجلسة وتفادي توقف العرض
            </h1>
            <p className="text-sm text-[#5E584F] dark:text-[#968F83] mb-6 leading-relaxed">
              حدث خلل مؤقت أثناء عرض الواجهة. جميع ملفاتك ومهام الخلفية محفوظة بأمان ويمكنك المتابعة فوراً.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center mb-6">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B4D3E] hover:bg-[#153D31] text-white font-bold text-sm transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>استئناف العمل مباشرة</span>
              </button>

              <button
                type="button"
                onClick={this.handleResetToHome}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#EFECE5] dark:bg-[#1C1B18] hover:bg-[#E5E0D8] dark:hover:bg-[#2A2825] text-[#2E2B27] dark:text-[#E5E0D8] font-semibold text-sm transition-colors cursor-pointer"
              >
                <Home className="w-4 h-4 text-[#7C7569] dark:text-[#968F83]" />
                <span>العودة للرئيسية</span>
              </button>
            </div>

            <div className="border-t border-[#E5E0D8] dark:border-[#2A2825] pt-4 text-right">
              <button
                type="button"
                onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                className="text-xs text-[#7C7569] dark:text-[#968F83] hover:text-[#4C4740] dark:hover:text-[#E5E0D8] flex items-center justify-between w-full cursor-pointer py-1"
              >
                <span>تفاصيل الخطأ التقني</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${this.state.showDetails ? 'rotate-180' : ''}`} />
              </button>

              {this.state.showDetails && (
                <div className="mt-2 p-3 bg-[#EFECE5] dark:bg-[#141311] rounded-xl text-left font-mono text-xs text-[#9F2B1D] dark:text-[#E68A7C] overflow-x-auto max-h-40" dir="ltr">
                  <p className="font-bold">{this.state.error?.name}: {this.state.error?.message}</p>
                  {this.state.errorInfo?.componentStack && (
                    <pre className="mt-1 text-[11px] text-[#5E584F] dark:text-[#968F83] opacity-80 whitespace-pre-wrap">
                      {this.state.errorInfo.componentStack}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return <div key={this.state.recoveryKey}>{this.props.children}</div>;
  }
}

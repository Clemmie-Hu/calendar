import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './app';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      staleTime: 5_000,
    },
  },
});

/** 桌面端没有控制台，出错直接画在窗口上，避免"一片透明什么也看不到" */
const showBootError = (label: string, detail: unknown): void => {
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;inset:0;background:#fff;color:#b42318;font:12px/1.5 Consolas,monospace;padding:8px;white-space:pre-wrap;overflow:auto;z-index:99999';
  const text =
    detail instanceof Error
      ? `${detail.message}\n${detail.stack ?? ''}`
      : String(detail);
  box.textContent = `${label}\n${text}`;
  document.body.appendChild(box);
};

window.addEventListener('error', (event) => {
  showBootError('窗口脚本错误', event.error ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  showBootError('未处理的异步错误', event.reason);
});

const container = document.getElementById('root');

if (!container) {
  showBootError('启动失败', '找不到 #root 挂载点');
} else {
  try {
    ReactDOM.createRoot(container).render(
      <React.StrictMode>
        <QueryClientProvider client={queryClient}>
          <App />
          <Toaster position="top-center" theme="light" offset={12} />
        </QueryClientProvider>
      </React.StrictMode>,
    );
  } catch (error) {
    showBootError('启动失败', error);
  }
}

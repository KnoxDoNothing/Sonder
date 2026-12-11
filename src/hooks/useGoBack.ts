import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/** Goes back within the app; if there is no in-app history (e.g. launched straight into this page), goes home. */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/', { replace: true });
  }, [navigate]);
}

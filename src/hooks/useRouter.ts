import { useCallback, useEffect, useState } from 'react';
import { UserRole } from '../types';

export interface RouteState {
  path: string;
  query: Record<string, string>;
}

export const ROLE_HOME_ROUTE: Record<UserRole, string> = {
  [UserRole.ADMIN]: '/admin/dashboard',
  [UserRole.STUDENT]: '/student/dashboard',
};

function parseHash(): RouteState {
  if (typeof window === 'undefined') {
    return { path: '/login', query: {} };
  }
  const rawHash = window.location.hash.replace(/^#/, '') || '/login';
  const [pathPart, queryPart] = rawHash.split('?');
  const query: Record<string, string> = {};
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    params.forEach((value, key) => {
      query[key] = value;
    });
  }
  return {
    path: pathPart || '/login',
    query,
  };
}

export function useRouter() {
  const [route, setRoute] = useState<RouteState>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((to: string) => {
    const normalized = to.startsWith('/') ? to : `/${to}`;
    if (typeof window !== 'undefined') {
      window.location.hash = normalized;
    }
    setRoute(parseHash());
  }, []);

  return { route, navigate };
}

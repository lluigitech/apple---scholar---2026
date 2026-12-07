import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_ORIGIN } from '../utils/apiConfig.js';
import { AuthContext, clearAuthStorage } from './auth';

const AuthProvider = ({ children }) => {
    const [session, setSession] = useState(() => ({
        status: localStorage.getItem('token') ? 'checking' : 'anonymous',
        user: null,
    }));

    const refreshSession = useCallback(async () => {
        const token = localStorage.getItem('token');
        if (!token) {
            setSession({ status: 'anonymous', user: null });
            return null;
        }

        setSession({ status: 'checking', user: null });
        try {
            const { data } = await axios.get(`${API_ORIGIN}/api/session`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const user = data.user;
            localStorage.setItem('role', user.role);
            localStorage.setItem('name', user.name || '');
            localStorage.setItem('email', user.email || '');
            localStorage.setItem('id', user.id);
            if (user.scholar_id) localStorage.setItem('scholar_id', user.scholar_id);
            if (user.year_level) localStorage.setItem('year_level', user.year_level);
            else localStorage.removeItem('year_level');
            if (user.must_change_password) localStorage.setItem('must_change_password', 'true');
            else localStorage.removeItem('must_change_password');
            setSession({ status: 'authenticated', user });
            return user;
        } catch (error) {
            if (error.response?.status === 401 || error.response?.status === 403) {
                clearAuthStorage();
                setSession({ status: 'anonymous', user: null });
            } else {
                setSession({ status: 'unavailable', user: null });
            }
            return null;
        }
    }, []);

    const acceptLogin = useCallback((user) => {
        setSession({ status: 'authenticated', user });
    }, []);

    const logout = useCallback(async () => {
        const token = localStorage.getItem('token');
        try {
            if (token) {
                await axios.post(`${API_ORIGIN}/api/logout`, {}, {
                    headers: { Authorization: `Bearer ${token}` },
                    timeout: 5000,
                });
            }
        } catch (error) {
            console.error('Unable to invalidate the server session during logout:', error);
        } finally {
            clearAuthStorage();
            setSession({ status: 'anonymous', user: null });
        }
    }, []);

    useEffect(() => {
        const initialCheck = window.setTimeout(() => refreshSession(), 0);
        const onPageShow = (event) => {
            if (event.persisted) refreshSession();
        };
        const onPopState = () => refreshSession();
        const onStorage = (event) => {
            if (event.key === 'token') refreshSession();
        };
        const onUnauthorized = () => {
            clearAuthStorage();
            setSession({ status: 'anonymous', user: null });
        };

        const interceptorId = axios.interceptors.response.use(
            (response) => response,
            (error) => {
                const url = error.config?.url || '';
                if (
                    error.response?.status === 401 &&
                    !/\/(login|logout)(?:[?#]|$)/i.test(url)
                ) {
                    onUnauthorized();
                }
                return Promise.reject(error);
            },
        );

        window.addEventListener('pageshow', onPageShow);
        window.addEventListener('popstate', onPopState);
        window.addEventListener('storage', onStorage);
        return () => {
            window.clearTimeout(initialCheck);
            window.removeEventListener('pageshow', onPageShow);
            window.removeEventListener('popstate', onPopState);
            window.removeEventListener('storage', onStorage);
            axios.interceptors.response.eject(interceptorId);
        };
    }, [refreshSession]);

    useEffect(() => {
        if (session.status !== 'authenticated' || !session.user?.expires_at) return undefined;
        const expiresIn = Math.max(0, session.user.expires_at * 1000 - Date.now());
        const expirationTimer = window.setTimeout(() => {
            clearAuthStorage();
            setSession({ status: 'anonymous', user: null });
        }, expiresIn);
        return () => window.clearTimeout(expirationTimer);
    }, [session]);

    const value = useMemo(() => ({
        ...session,
        refreshSession,
        acceptLogin,
        logout,
    }), [session, refreshSession, acceptLogin, logout]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;

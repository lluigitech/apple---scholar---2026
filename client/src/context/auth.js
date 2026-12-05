import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

const AUTH_STORAGE_KEYS = [
    'token',
    'role',
    'name',
    'email',
    'id',
    'user_id',
    'scholar_id',
    'year_level',
    'must_change_password',
];

export const ROLE_HOME = {
    admin: '/admin',
    officer: '/officer',
    scholar: '/scholar',
};

export const clearAuthStorage = () => {
    AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within AuthProvider');
    return context;
};

// Supabase configuration for EduQuest
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const isProduction = import.meta.env.PROD;

// Mock client used strictly in local development when VITE_SUPABASE_* env vars are unset
const createMockSupabaseClient = () => {
  return {
    auth: {
      signUp: async ({ email, options = {} }) => {
        console.log('Mock signup:', { email, options });
        return {
          data: {
            user: {
              id: 'mock-user-id-' + Date.now(),
              email,
              user_metadata: options.data || {},
            },
            session: {
              access_token: 'mock-access-token',
              refresh_token: 'mock-refresh-token',
            },
          },
          error: null,
        };
      },

      signInWithPassword: async ({ email }) => {
        console.log('Mock signin:', { email });
        return {
          data: {
            user: {
              id: 'mock-user-id-' + Date.now(),
              email,
              user_metadata: { display_name: email.split('@')[0] },
            },
            session: {
              access_token: 'mock-access-token',
              refresh_token: 'mock-refresh-token',
            },
          },
          error: null,
        };
      },

      signInWithOAuth: async ({ provider, options = {} }) => {
        console.log('Mock OAuth signin:', { provider, options });
        window.location.href = `#mock-oauth-${provider}`;
        return { data: null, error: null };
      },

      signOut: async () => {
        console.log('Mock signout');
        return { error: null };
      },

      getSession: async () => {
        const mockSession = localStorage.getItem('eduquest-mock-session');
        if (mockSession) {
          return {
            data: { session: JSON.parse(mockSession) },
            error: null,
          };
        }
        return { data: { session: null }, error: null };
      },

      onAuthStateChange: (callback) => {
        setTimeout(() => {
          const mockSession = localStorage.getItem('eduquest-mock-session');
          if (mockSession) {
            callback('SIGNED_IN', JSON.parse(mockSession));
          } else {
            callback('SIGNED_OUT', null);
          }
        }, 100);

        return {
          data: {
            subscription: {
              unsubscribe: () => console.log('Mock auth listener unsubscribed'),
            },
          },
        };
      },
    },

    from: (table) => ({
      select: () => ({
        eq: (column, value) => ({
          single: async () => {
            console.log(`Mock select from ${table} where ${column} = ${value}`);
            return { data: null, error: null };
          },
        }),
        order: (column) => ({
          limit: (count) => ({
            async: async () => {
              console.log(`Mock select from ${table} order by ${column} limit ${count}`);
              return { data: [], error: null };
            },
          }),
        }),
      }),

      insert: (data) => ({
        select: () => ({
          single: async () => {
            console.log(`Mock insert into ${table}:`, data);
            return { data: { id: 'mock-id-' + Date.now(), ...data }, error: null };
          },
        }),
      }),

      update: (data) => ({
        eq: (column, value) => ({
          select: () => ({
            single: async () => {
              console.log(`Mock update ${table} set`, data, `where ${column} = ${value}`);
              return { data: { ...data }, error: null };
            },
          }),
        }),
      }),

      delete: () => ({
        eq: (column, value) => ({
          async: async () => {
            console.log(`Mock delete from ${table} where ${column} = ${value}`);
            return { data: null, error: null };
          },
        }),
      }),
    }),

    storage: {
      from: (bucket) => ({
        upload: async (path, file) => {
          console.log(`Mock upload to ${bucket}/${path}:`, file);
          return { data: { path }, error: null };
        },

        getPublicUrl: (path) => {
          return {
            data: { publicUrl: `https://mock-storage.supabase.co/${bucket}/${path}` },
          };
        },
      }),
    },

    channel: (name) => ({
      on: (event) => {
        console.log(`Mock realtime subscription: ${name} - ${event}`);
        return {
          subscribe: () => console.log('Mock subscription started'),
        };
      },
    }),
  };
};

function initSupabaseClient() {
  if (supabaseUrl && supabaseAnonKey) {
    return createClient(supabaseUrl, supabaseAnonKey);
  }
  if (isProduction) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables in production.'
    );
  }
  return createMockSupabaseClient();
}

export const supabase = initSupabaseClient();

export const getCurrentUser = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user || null;
};

export const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  if (!error) {
    localStorage.removeItem('eduquest-mock-session');
  }
  return { error };
};

export default supabase;

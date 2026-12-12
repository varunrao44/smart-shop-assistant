import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabase';

export default function AuthScreen() {
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async () => {
    setMessage('');
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const client = getSupabaseClient();
      if (isCreatingAccount) {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (!data.session) {
          setMessage('Account created. Check your email to confirm your address, then sign in.');
        }
      } else {
        const { error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.brand}>Smart Shop Assistant</Text>
        <Text style={styles.title}>
          {isSupabaseConfigured
            ? isCreatingAccount
              ? 'Create your shop account'
              : 'Welcome back'
            : 'Deployment setup needed'}
        </Text>

        {!isSupabaseConfigured ? (
          <Text style={styles.body}>
            Configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your
            deployment environment before enabling sign-in.
          </Text>
        ) : (
          <>
            <Text style={styles.body}>
              Sign in to securely access your shop inventory and sales across devices.
            </Text>
            <Text style={styles.privacyNote}>
              AI features send relevant shop details, photos, or audio to Google Gemini for
              processing.
            </Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor="#9CA3AF"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              editable={!isSubmitting}
            />
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Password (at least 8 characters)"
              placeholderTextColor="#9CA3AF"
              secureTextEntry
              autoComplete={isCreatingAccount ? 'new-password' : 'current-password'}
              editable={!isSubmitting}
            />
            {message ? <Text style={styles.success}>{message}</Text> : null}
            {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
            <TouchableOpacity
              style={[styles.submitButton, isSubmitting && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={
                isSubmitting ||
                !email.trim() ||
                (isCreatingAccount && password.length < 8) ||
                !password
              }
            >
              {isSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitText}>
                  {isCreatingAccount ? 'Create account' : 'Sign in'}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.switchButton}
              onPress={() => {
                setIsCreatingAccount((current) => !current);
                setMessage('');
                setErrorMessage('');
              }}
              disabled={isSubmitting}
            >
              <Text style={styles.switchText}>
                {isCreatingAccount
                  ? 'Already have an account? Sign in'
                  : 'New here? Create an account'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F3F4F6',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 28,
    gap: 14,
    boxShadow: '0px 8px 24px rgba(15, 23, 42, 0.08)',
  },
  brand: {
    color: '#4F46E5',
    fontSize: 15,
    fontWeight: '700',
  },
  title: {
    color: '#111827',
    fontSize: 27,
    fontWeight: '700',
  },
  body: {
    color: '#6B7280',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 8,
  },
  privacyNote: {
    color: '#6B7280',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 8,
  },
  input: {
    minHeight: 48,
    borderColor: '#D1D5DB',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 13,
    color: '#111827',
    backgroundColor: '#fff',
  },
  submitButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: '#4F46E5',
    marginTop: 4,
  },
  disabledButton: {
    opacity: 0.6,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  switchButton: {
    alignItems: 'center',
    padding: 8,
  },
  switchText: {
    color: '#4F46E5',
    fontWeight: '600',
  },
  success: {
    color: '#047857',
    fontSize: 14,
  },
  error: {
    color: '#B91C1C',
    fontSize: 14,
  },
});

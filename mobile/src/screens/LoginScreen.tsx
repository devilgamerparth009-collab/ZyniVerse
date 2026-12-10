import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Animated,
  Easing,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

WebBrowser.maybeCompleteAuthSession();
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api, WEB_HOST } from '../services/api';
import { createGuestProfile } from '../services/guest';
import { DiscordLogo, GitHubLogo, GoogleLogo } from '../components/SocialIcons';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import { alpha, neon, radius } from '../theme/cinematic';

type Mode = 'login' | 'signup';
type Provider = 'google' | 'github' | 'discord';
const SOCIAL_PROVIDERS: Provider[] = ['google', 'github', 'discord'];

/** Labelled input with an icon, focus ring and optional password reveal. */
function Field({
  label,
  icon,
  tint,
  value,
  onChangeText,
  placeholder,
  secure,
  showSecure,
  onToggleSecure,
  keyboardType,
  maxLength,
  helper,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secure?: boolean;
  showSecure?: boolean;
  onToggleSecure?: () => void;
  keyboardType?: 'default' | 'email-address' | 'number-pad';
  maxLength?: number;
  helper?: string;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{label}</Text>
      <View
        style={[
          styles.fieldRow,
          {
            backgroundColor: alpha(colors.surface, 0.9),
            borderColor: focused ? alpha(tint, 0.75) : alpha(colors.border, 0.9),
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={18}
          color={focused ? tint : colors.textDim}
          style={styles.fieldIcon}
        />
        <TextInput
          style={[styles.fieldInput, { color: colors.text }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secure ? !showSecure : false}
          keyboardType={keyboardType ?? 'default'}
          maxLength={maxLength}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {secure ? (
          <TouchableOpacity
            style={styles.fieldAction}
            onPress={onToggleSecure}
            activeOpacity={0.7}
            accessibilityLabel={showSecure ? 'Hide password' : 'Show password'}
          >
            <Ionicons
              name={showSecure ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {helper ? (
        <Text style={[styles.fieldHelper, { color: colors.textDim }]}>{helper}</Text>
      ) : null}
    </View>
  );
}

export default function LoginScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const primaryAccent = isLaunch ? '#22d3ee' : colors.primary || neon.violet;

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Social sign-in stays inside the app: the provider page loads in a WebView
  // and the website hands the finished session back through postMessage.
  const [providers, setProviders] = useState<Record<string, { id: string; name: string }>>({});
  const [oauthBusy, setOauthBusy] = useState<Provider | null>(null);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const oauthFinished = useRef(false);

  const brandAnim = useRef(new Animated.Value(0)).current;
  const cardAnim = useRef(new Animated.Value(0)).current;
  const contentAnim = useRef(new Animated.Value(1)).current;
  const segmentAnim = useRef(new Animated.Value(0)).current;
  const [segmentWidth, setSegmentWidth] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      brandAnim.setValue(1);
      cardAnim.setValue(1);
      return;
    }
    Animated.stagger(110, [
      Animated.timing(brandAnim, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(cardAnim, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [brandAnim, cardAnim, reducedMotion]);

  // Animate the card body whenever the form mode changes so switching between
  // Sign In and Sign Up feels deliberate rather than an instant swap.
  useEffect(() => {
    if (reducedMotion) {
      contentAnim.setValue(1);
      return;
    }
    contentAnim.setValue(0);
    Animated.timing(contentAnim, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [contentAnim, mode, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      segmentAnim.setValue(mode === 'login' ? 0 : 1);
      return;
    }
    Animated.spring(segmentAnim, {
      toValue: mode === 'login' ? 0 : 1,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  }, [mode, reducedMotion, segmentAnim]);

  useEffect(() => {
    let alive = true;
    api.auth
      .providers()
      .then((list) => {
        if (alive) setProviders(list || {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Signup enforces the server's 8-character minimum; login must still allow
  // older 6-7 character accounts that web sign-in accepts.
  const passwordOk = mode === 'signup' ? password.length >= 8 : password.length > 0;
  const canSubmit =
    email.trim().length > 0 &&
    passwordOk &&
    (mode === 'login' || username.trim().length >= 3);

  const switchMode = useCallback((next: Mode) => {
    setMode(next);
    setVerificationEmail(null);
    setError(null);
    setNotice(null);
    setOauthError(null);
    setMfaRequired(false);
    setTotp('');
  }, []);

  /**
   * Email/password is verified by the dedicated mobile endpoint. Everything
   * happens in-app: the returned Auth.js JWT is stored and sent as a Bearer
   * token, so no Custom Tab, external browser or OAuth redirect is involved.
   */
  const submit = async () => {
    if (!canSubmit || loading) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    setOauthError(null);
    try {
      if (mode === 'login') {
        await api.auth.login(email.trim(), password, mfaRequired ? totp.trim() : undefined);
        setMfaRequired(false);
        setTotp('');
        navigation.goBack();
        return;
      }
      const pending = await api.auth.register(email.trim(), username.trim(), password);
      setVerificationEmail(pending.email);
      setMode('login');
      setPassword('');
      setNotice(`We sent a verification link to ${pending.email}. Verify it, then sign in.`);
    } catch (e: any) {
      if (e?.mfaRequired) {
        setMfaRequired(true);
        setTotp('');
      }
      setError(e?.message || 'Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!verificationEmail || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      await api.auth.resendVerification(verificationEmail);
      setNotice('Verification email sent again. Check your inbox.');
    } catch (e: any) {
      setError(e?.message || 'Could not resend the verification email. Please try again.');
    } finally {
      setResending(false);
    }
  };

  const openSocial = useCallback(
    async (provider: Provider) => {
      if (oauthBusy || loading) return;
      setError(null);
      setOauthError(null);
      setOauthBusy(provider);
      try {
        // Google uses native in-app auth session (no website login dependency).
        if (provider === 'google') {
          const clientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim();
          if (!clientId) {
            throw new Error('Google sign-in is not configured in this build.');
          }
          const returnUrl = Linking.createURL('auth');
          const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
          const authUrl =
            'https://accounts.google.com/o/oauth2/v2/auth' +
            `?client_id=${encodeURIComponent(clientId)}` +
            `&redirect_uri=${encodeURIComponent(returnUrl)}` +
            '&response_type=id_token' +
            `&scope=${encodeURIComponent('openid email profile')}` +
            `&nonce=${encodeURIComponent(nonce)}` +
            '&prompt=select_account';

          const result = await WebBrowser.openAuthSessionAsync(authUrl, returnUrl);
          if (result.type !== 'success' || !result.url) return;

          // id_token comes back in URL fragment (#id_token=...) or query.
          const returned = result.url;
          const fragment = returned.includes('#') ? returned.split('#')[1] : '';
          const params = new URLSearchParams(fragment || new URL(returned).search);
          const idToken = params.get('id_token');
          if (!idToken) {
            throw new Error('Google sign-in did not return a token. Please try again.');
          }

          await api.auth.loginWithGoogleIdToken(idToken);
          navigation.goBack();
          return;
        }

        // GitHub/Discord fallback: web auth session handoff.
        const returnUrl = Linking.createURL('auth');
        const startUrl = `${WEB_HOST}/login?provider=${encodeURIComponent(provider)}&mobile=1&redirect=${encodeURIComponent(returnUrl)}`;
        const result = await WebBrowser.openAuthSessionAsync(startUrl, returnUrl);
        if (result.type !== 'success' || !result.url) return;
        const url = new URL(result.url);
        const cookie = url.searchParams.get('cookie');
        if (!cookie || !cookie.includes('session-token=')) {
          throw new Error('Sign-in did not return a valid session. Please try again.');
        }
        let profile: { id: string; username: string; email: string; avatar?: string | null } | undefined;
        const userParam = url.searchParams.get('user');
        if (userParam) {
          try {
            const u = JSON.parse(userParam);
            if (u?.id) profile = { id: String(u.id), username: String(u.name || u.email || 'User'), email: String(u.email || ''), avatar: u.image || null };
          } catch { /* ignore */ }
        }
        await api.auth.setCookie(cookie, profile);
        const user = (await api.auth.current()) || profile;
        if (!user) throw new Error('Could not verify the social sign-in. Please try again.');
        navigation.goBack();
      } catch (e: any) {
        if (e?.message !== 'dismiss') {
          setOauthError(e?.message || 'Could not finish social sign-in. Please try again.');
        }
      } finally {
        setOauthBusy(null);
      }
    },
    [oauthBusy, loading, navigation]
  );

  const continueAsGuest = useCallback(async () => {
    if (loading || oauthBusy) return;
    setLoading(true);
    setError(null);
    try {
      await createGuestProfile();
      navigation.goBack();
    } catch (e: any) {
      setError(e?.message || 'Could not start guest mode. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [loading, navigation, oauthBusy]);

  const brandStyle = {
    opacity: brandAnim,
    transform: [{ translateY: brandAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };
  const cardStyle = {
    opacity: cardAnim,
    transform: [{ translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
  };
  const contentStyle = {
    opacity: contentAnim,
    transform: [
      { translateY: contentAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
    ],
  };

  // Google/GitHub stay visible even if provider discovery is slow or the
  // server only reports credentials. Discord remains opt-in because it was
  // never part of the standard website/app login.
  const availableSocial = SOCIAL_PROVIDERS.filter(
    (provider) => provider !== 'discord' || !!providers[provider]
  );

  const segmentPadding = 4;
  const segmentInner = Math.max(0, segmentWidth - segmentPadding * 2);
  const indicatorWidth = segmentInner / 2;
  const indicatorX = segmentAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, indicatorWidth],
  });

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <AmbientGlow tint={primaryAccent} tintAlt={neon.magenta} intensity={0.9} />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.brandRow, brandStyle]}>
          <View
            style={[
              styles.logoTile,
              { borderColor: alpha(primaryAccent, 0.3), backgroundColor: alpha(colors.surface, 0.95) },
            ]}
          >
            <Image
              source={require('../assets/logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>
          <View style={styles.brandCopy}>
            <Text style={[styles.brandName, { color: colors.text }]}>
              Zyni<Text style={{ color: primaryAccent }}>Verse</Text>
            </Text>
            <Text style={[styles.brandSub, { color: colors.textMuted }]}>
              Your anime universe
            </Text>
          </View>
          <View
            style={[
              styles.securePill,
              { backgroundColor: alpha(primaryAccent, 0.12), borderColor: alpha(primaryAccent, 0.24) },
            ]}
          >
            <Ionicons name="shield-checkmark" size={13} color={primaryAccent} />
            <Text style={[styles.securePillText, { color: primaryAccent }]}>Secure</Text>
          </View>
        </Animated.View>

        <Animated.View style={[styles.card, cardStyle]}>
          <NeonSurface tint={primaryAccent} active style={styles.cardSurface}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {verificationEmail
                ? 'One last step'
                : mode === 'login'
                  ? 'Welcome back'
                  : 'Join the fandom'}
            </Text>
            <Text style={[styles.cardSubtitle, { color: colors.textMuted }]}>
              {verificationEmail
                ? 'Confirm your email to unlock your account.'
                : mode === 'login'
                  ? 'Sign in to sync your watchlist, dubs, ratings and community activity.'
                  : 'Create an account to track anime, save episodes and join the conversation.'}
            </Text>

            {verificationEmail ? (
              <View style={styles.verification}>
                <View
                  style={[
                    styles.verificationIcon,
                    { backgroundColor: alpha(primaryAccent, 0.14) },
                  ]}
                >
                  <Ionicons name="mail-unread-outline" size={28} color={primaryAccent} />
                </View>
                <Text style={[styles.verificationTitle, { color: colors.text }]}>
                  Check your inbox
                </Text>
                <Text style={[styles.verificationBody, { color: colors.textMuted }]}>
                  We sent a verification link to {verificationEmail}. Open it, then come back and
                  sign in.
                </Text>

                {notice ? (
                  <Text style={[styles.noticeText, { color: colors.success }]}>{notice}</Text>
                ) : null}
                {error ? (
                  <View
                    style={[
                      styles.errorBox,
                      { backgroundColor: alpha(colors.error, 0.1), borderColor: alpha(colors.error, 0.4) },
                    ]}
                  >
                    <Ionicons name="alert-circle" size={15} color={colors.error} />
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.submitButton,
                    { backgroundColor: primaryAccent, shadowColor: primaryAccent },
                  ]}
                  onPress={resend}
                  disabled={resending}
                  activeOpacity={0.86}
                >
                  {resending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitText}>Resend email</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modeSwitch}
                  onPress={() => {
                    setVerificationEmail(null);
                    setNotice(null);
                    setError(null);
                    setMode('login');
                  }}
                >
                  <Text style={[styles.modeSwitchText, { color: colors.textMuted }]}>
                    Already verified?{' '}
                    <Text style={[styles.modeSwitchLink, { color: primaryAccent }]}>Sign In</Text>
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View
                  style={[
                    styles.segment,
                    {
                      backgroundColor: alpha(colors.background, 0.65),
                      borderColor: alpha(colors.border, 0.9),
                    },
                  ]}
                  onLayout={(event) => setSegmentWidth(event.nativeEvent.layout.width)}
                >
                  {indicatorWidth > 0 ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.segmentIndicator,
                        {
                          width: indicatorWidth,
                          backgroundColor: alpha(primaryAccent, 0.16),
                          borderColor: alpha(primaryAccent, 0.4),
                          transform: [{ translateX: indicatorX }],
                        },
                      ]}
                    />
                  ) : null}
                  {(['login', 'signup'] as Mode[]).map((item) => {
                    const active = mode === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        style={styles.segmentTab}
                        activeOpacity={0.85}
                        onPress={() => switchMode(item)}
                        accessibilityLabel={item === 'login' ? 'Sign in' : 'Sign up'}
                      >
                        <Ionicons
                          name={item === 'login' ? 'log-in-outline' : 'person-add-outline'}
                          size={16}
                          color={active ? primaryAccent : colors.textMuted}
                        />
                        <Text
                          style={[
                            styles.segmentText,
                            { color: active ? primaryAccent : colors.textMuted },
                          ]}
                        >
                          {item === 'login' ? 'Sign In' : 'Sign Up'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Animated.View style={contentStyle}>
                  {mode === 'signup' ? (
                    <Field
                      label="Username"
                      icon="person-outline"
                      tint={primaryAccent}
                      value={username}
                      onChangeText={setUsername}
                      placeholder="Choose a username"
                    />
                  ) : null}

                  <Field
                    label="Email"
                    icon="mail-outline"
                    tint={primaryAccent}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@domain.com"
                    keyboardType="email-address"
                  />

                  <Field
                    label="Password"
                    icon="lock-closed-outline"
                    tint={primaryAccent}
                    value={password}
                    onChangeText={setPassword}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Your password'}
                    secure
                    showSecure={showPassword}
                    onToggleSecure={() => setShowPassword((value) => !value)}
                    helper={
                      mode === 'signup' ? 'Use at least 8 characters.' : undefined
                    }
                  />

                  {mode === 'login' && mfaRequired ? (
                    <Field
                      label="Two-factor code"
                      icon="keypad-outline"
                      tint={primaryAccent}
                      value={totp}
                      onChangeText={setTotp}
                      placeholder="6-digit authenticator code"
                      keyboardType="number-pad"
                      maxLength={6}
                      helper="Enter the code from your authenticator app, then sign in again."
                    />
                  ) : null}

                  {error ? (
                    <View
                      style={[
                        styles.errorBox,
                        { backgroundColor: alpha(colors.error, 0.1), borderColor: alpha(colors.error, 0.4) },
                      ]}
                    >
                      <Ionicons name="alert-circle" size={15} color={colors.error} />
                      <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    style={[
                      styles.submitButton,
                      { backgroundColor: primaryAccent, shadowColor: primaryAccent },
                      (!canSubmit || loading) && styles.submitDisabled,
                    ]}
                    onPress={submit}
                    disabled={!canSubmit || loading}
                    activeOpacity={0.86}
                  >
                    {loading ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <Text style={styles.submitText}>
                          {mode === 'login' ? 'Sign In' : 'Create Account'}
                        </Text>
                        <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                      </>
                    )}
                  </TouchableOpacity>
                </Animated.View>

                {availableSocial.length > 0 ? (
                  <View style={styles.socialBlock}>
                    <View style={styles.socialDivider}>
                      <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                      <Text style={[styles.dividerText, { color: colors.textDim }]}>
                        or continue with
                      </Text>
                      <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                    </View>
                    <View style={styles.socialRow}>
                      {availableSocial.map((provider) => (
                        <TouchableOpacity
                          key={provider}
                          style={[
                            styles.socialButton,
                            {
                              backgroundColor: alpha(colors.surface, 0.9),
                              borderColor: alpha(colors.border, 0.9),
                            },
                            !!oauthBusy && styles.submitDisabled,
                          ]}
                          onPress={() => void openSocial(provider)}
                          disabled={!!oauthBusy || loading}
                          activeOpacity={0.82}
                        >
                          {provider === 'google' ? (
                            <GoogleLogo size={18} />
                          ) : provider === 'github' ? (
                            <GitHubLogo size={18} color={colors.text} />
                          ) : (
                            <DiscordLogo size={18} color={colors.text} />
                          )}
                          <Text style={[styles.socialText, { color: colors.text }]}>
                            {provider === 'google'
                              ? 'Google'
                              : provider === 'github'
                                ? 'GitHub'
                                : 'Discord'}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    {oauthError ? (
                      <Text style={[styles.oauthErrorText, { color: colors.error }]}>
                        {oauthError}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </>
            )}
          </NeonSurface>
        </Animated.View>

        <View style={styles.trustRow}>
          <Ionicons name="lock-closed" size={12} color={colors.textDim} />
          <Text style={[styles.trustText, { color: colors.textDim }]}>
            Email and social sign-in both stay inside the app — no external browser.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.guestBtn, { borderColor: alpha(colors.border, 0.9), backgroundColor: alpha(colors.surface, 0.7) }]}
          onPress={() => void continueAsGuest()}
          activeOpacity={0.85}
          disabled={loading || !!oauthBusy}
        >
          <View style={[styles.guestIcon, { backgroundColor: alpha(primaryAccent, 0.14) }]}>
            <Ionicons name="person-outline" size={18} color={primaryAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.guestTitle, { color: colors.text }]}>Continue as Guest</Text>
            <Text style={[styles.guestSub, { color: colors.textMuted }]}>
              Browse, discover and plan now. Sign in later to sync.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
        </TouchableOpacity>
      </ScrollView>

    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
  },
  logoTile: {
    width: 52,
    height: 52,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 36,
    height: 36,
    borderRadius: 11,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  brandSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  securePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  securePillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  card: {
    width: '100%',
  },
  cardSurface: {
    padding: 18,
    borderRadius: radius.panel,
  },
  cardTitle: {
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 16,
  },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 15,
    borderWidth: 1,
    marginBottom: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  segmentIndicator: {
    position: 'absolute',
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  segmentTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    zIndex: 1,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '800',
  },
  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginLeft: 2,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  fieldIcon: {
    marginLeft: 13,
  },
  fieldInput: {
    flex: 1,
    fontSize: 15,
    paddingHorizontal: 10,
    paddingVertical: 13,
  },
  fieldAction: {
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  fieldHelper: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 5,
    marginLeft: 2,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: 16,
    marginTop: 4,
    elevation: 8,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  socialBlock: {
    marginTop: 16,
  },
  socialDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    opacity: 0.6,
  },
  dividerText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  socialRow: {
    flexDirection: 'row',
    gap: 8,
  },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
  },
  socialText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  oauthErrorText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },
  verification: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  verificationIcon: {
    width: 62,
    height: 62,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verificationTitle: {
    fontSize: 19,
    fontWeight: '900',
  },
  verificationBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  modeSwitch: {
    marginTop: 14,
    alignItems: 'center',
  },
  modeSwitchText: {
    fontSize: 12.5,
  },
  modeSwitchLink: {
    fontWeight: '800',
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    paddingHorizontal: 8,
  },
  trustText: {
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: 'center',
    flexShrink: 1,
  },
  guestBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  guestIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  guestSub: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 15,
  },
  oauthContainer: {
    flex: 1,
  },
  oauthHeader: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  oauthClose: {
    width: 70,
  },
  oauthCloseText: {
    fontSize: 13,
    fontWeight: '700',
  },
  oauthTitle: {
    fontSize: 14,
    fontWeight: '800',
    flex: 1,
    textAlign: 'center',
  },
  oauthWebView: {
    flex: 1,
  },
});

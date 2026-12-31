import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
} from 'react-native-webview/lib/WebViewTypes';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

const MAP_URL = 'https://anhgiang22112003.github.io/vietmap-3d/?expo=1';
const ALLOWED_ORIGIN = 'https://anhgiang22112003.github.io';

type WebBridgeMessage =
  | { type: 'REQUEST_GPS' }
  | { type: 'START_NAV' }
  | { type: 'STOP_NAV' }
  | { type: 'SPEAK'; text: string; interrupt?: boolean }
  | { type: 'STOP_SPEAK' }
  | { type: 'HAPTIC'; style?: 'light' | 'medium' | 'success' }
  | { type: 'OPEN_URL'; url: string };

type WebViewInstance = WebView<Record<string, unknown>>;

function MainScreen() {
  const webViewRef = useRef<WebViewInstance>(null);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const webLoadedRef = useRef(false);
  const lastCoordsRef = useRef<Location.LocationObjectCoords | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gpsDenied, setGpsDenied] = useState(false);

  const pushCoordsToWeb = useCallback((coords: Location.LocationObjectCoords) => {
    lastCoordsRef.current = coords;
    if (!webLoadedRef.current || !webViewRef.current) return;

    const payload = JSON.stringify({
      lng: coords.longitude,
      lat: coords.latitude,
      accuracy: coords.accuracy ?? 15,
      speed: coords.speed ?? 0,
      heading: coords.heading ?? -1,
    });
    webViewRef.current.injectJavaScript(
      `window.__expoReceiveGps && window.__expoReceiveGps(${payload}); true;`
    );
  }, []);

  const startLocationWatcher = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsDenied(true);
        return false;
      }
      setGpsDenied(false);

      const lastKnown = await Location.getLastKnownPositionAsync();
      if (lastKnown?.coords) {
        pushCoordsToWeb(lastKnown.coords);
      }

      if (!watchSubRef.current) {
        watchSubRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000,
            distanceInterval: 1,
          },
          (loc) => {
            pushCoordsToWeb(loc.coords);
          }
        );
      }
      return true;
    } catch {
      return false;
    }
  }, [pushCoordsToWeb]);

  useEffect(() => {
    startLocationWatcher();
    return () => {
      watchSubRef.current?.remove();
      watchSubRef.current = null;
      deactivateKeepAwake('vietmap-nav').catch(() => {});
      Speech.stop();
    };
  }, [startLocationWatcher]);

  const handleRequestGps = useCallback(async () => {
    const ok = await startLocationWatcher();
    if (!ok) return;
    try {
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      pushCoordsToWeb(current.coords);
    } catch {
      if (lastCoordsRef.current) {
        pushCoordsToWeb(lastCoordsRef.current);
      }
    }
  }, [pushCoordsToWeb, startLocationWatcher]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let msg: WebBridgeMessage | null = null;
      try {
        msg = JSON.parse(event.nativeEvent.data) as WebBridgeMessage;
      } catch {
        return;
      }
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case 'REQUEST_GPS':
          handleRequestGps();
          break;
        case 'START_NAV':
          activateKeepAwakeAsync('vietmap-nav').catch(() => {});
          startLocationWatcher();
          break;
        case 'STOP_NAV':
          deactivateKeepAwake('vietmap-nav').catch(() => {});
          break;
        case 'SPEAK':
          if (msg.text) {
            if (msg.interrupt) Speech.stop();
            Speech.speak(msg.text, {
              language: 'vi-VN',
              rate: Platform.OS === 'ios' ? 0.52 : 1.0,
              pitch: 1.0,
            });
          }
          break;
        case 'STOP_SPEAK':
          Speech.stop();
          break;
        case 'HAPTIC':
          if (msg.style === 'success') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          } else if (msg.style === 'medium') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          } else {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          }
          break;
        case 'OPEN_URL':
          if (msg.url && msg.url.startsWith('https://')) {
            Linking.openURL(msg.url).catch(() => {});
          }
          break;
      }
    },
    [handleRequestGps, startLocationWatcher]
  );

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <WebView<Record<string, unknown>>
        ref={webViewRef}
        source={{ uri: MAP_URL }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        geolocationEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        bounces={false}
        overScrollMode="never"
        allowsBackForwardNavigationGestures={false}
        contentInsetAdjustmentBehavior="never"
        onLoadStart={() => {
          setLoading(true);
          setLoadError(null);
        }}
        onLoadEnd={() => {
          webLoadedRef.current = true;
          setLoading(false);
          if (lastCoordsRef.current) {
            pushCoordsToWeb(lastCoordsRef.current);
          }
        }}
        onError={(e: WebViewErrorEvent) => {
          setLoading(false);
          setLoadError(e.nativeEvent.description || 'Không thể tải bản đồ.');
        }}
        onHttpError={(e: WebViewHttpErrorEvent) => {
          if (e.nativeEvent.statusCode >= 400) {
            setLoading(false);
            setLoadError(`Lỗi máy chủ (${e.nativeEvent.statusCode})`);
          }
        }}
        onShouldStartLoadWithRequest={(req: ShouldStartLoadRequest) => {
          if (req.url.startsWith(ALLOWED_ORIGIN) || req.url === 'about:blank') {
            return true;
          }
          if (req.url.startsWith('http')) {
            Linking.openURL(req.url).catch(() => {});
          }
          return false;
        }}
        onMessage={handleMessage}
      />

      {loading && !loadError && (
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color="#0F766E" />
            <Text style={styles.loadingTitle}>Đang mở Bản Đồ 3D...</Text>
            <Text style={styles.loadingSub}>Kết nối GPS & dữ liệu đường Việt Nam</Text>
          </View>
        </View>
      )}

      {loadError && (
        <View style={styles.overlay}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Không kết nối được bản đồ</Text>
            <Text style={styles.errorSub}>{loadError}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => {
                setLoadError(null);
                setLoading(true);
                webViewRef.current?.reload();
              }}
            >
              <Text style={styles.retryText}>Thử tải lại</Text>
            </Pressable>
          </View>
        </View>
      )}

      {gpsDenied && (
        <SafeAreaView style={styles.gpsBannerWrap} edges={['bottom']} pointerEvents="box-none">
          <View style={styles.gpsBanner}>
            <Text style={styles.gpsBannerText}>Chưa cấp quyền GPS cho ứng dụng</Text>
            <Pressable style={styles.gpsSettingsBtn} onPress={() => Linking.openSettings()}>
              <Text style={styles.gpsSettingsText}>Mở Cài đặt</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#EEF2F5',
  },
  webview: {
    flex: 1,
    backgroundColor: '#EEF2F5',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(238, 242, 245, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 22,
    paddingHorizontal: 26,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  loadingTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  loadingSub: {
    marginTop: 4,
    fontSize: 13,
    color: '#64748B',
  },
  errorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  errorSub: {
    marginTop: 6,
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 16,
    backgroundColor: '#0284C7',
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  gpsBannerWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 8,
  },
  gpsBanner: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  gpsBannerText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  gpsSettingsBtn: {
    backgroundColor: '#0EA5E9',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  gpsSettingsText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
});

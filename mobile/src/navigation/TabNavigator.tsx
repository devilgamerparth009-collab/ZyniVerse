import React, { useRef, useEffect } from 'react';
import { Text, StyleSheet, Animated, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { TabParamList } from './types';
import HomeScreen from '../screens/HomeScreen';
import TournamentsScreen from '../screens/TournamentsScreen';
import SearchScreen from '../screens/SearchScreen';
import ScheduleScreen from '../screens/ScheduleScreen';
import ForumScreen from '../screens/ForumScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FunZoneScreen from '../screens/FunZoneScreen';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useTabBarMetrics } from '../hooks/useTabBarHeight';
import { alpha, neon, radius } from '../theme/cinematic';

const Tab = createBottomTabNavigator<TabParamList>();

type TabKey = 'Home' | 'FunZone' | 'Tournaments' | 'Search' | 'Schedule' | 'Forum' | 'Profile';

const TABS: Record<TabKey, { icon: string; active: string; label: string }> = {
  Home: { icon: 'home-outline', active: 'home', label: 'Home' },
  FunZone: { icon: 'game-controller-outline', active: 'game-controller', label: 'Fun' },
  Tournaments: { icon: 'trophy-outline', active: 'trophy', label: 'Arena' },
  Search: { icon: 'compass-outline', active: 'compass', label: 'Discover' },
  Schedule: { icon: 'calendar-outline', active: 'calendar', label: 'Schedule' },
  Forum: { icon: 'chatbubbles-outline', active: 'chatbubbles', label: 'Forum' },
  Profile: { icon: 'person-outline', active: 'person', label: 'Profile' },
};

const TAB_TINT: Record<TabKey, string> = {
  Home: neon.violet,
  FunZone: neon.magenta,
  Tournaments: neon.amber,
  Search: neon.blue,
  Schedule: neon.cyan,
  Forum: neon.green,
  Profile: neon.indigo,
};

function AnimatedTabIcon({
  name,
  focused,
  tint,
  inactiveColor,
}: {
  name: string;
  focused: boolean;
  tint: string;
  inactiveColor: string;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const meta = TABS[name as TabKey] || { icon: 'ellipse-outline', active: 'ellipse', label: name };

  useEffect(() => {
    if (reducedMotion) {
      scale.setValue(focused ? 1.04 : 1);
      glow.setValue(focused ? 1 : 0);
      return;
    }
    Animated.spring(scale, { toValue: focused ? 1.08 : 1, useNativeDriver: true, tension: 120, friction: 8 }).start();
    Animated.timing(glow, { toValue: focused ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [focused, glow, reducedMotion, scale]);

  return (
    <View style={styles.iconStage}>
      {focused ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.activeHalo, { backgroundColor: alpha(tint, 0.12), opacity: glow }]}
        />
      ) : null}
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons
          name={(focused ? meta.active : meta.icon) as any}
          size={20}
          color={focused ? tint : inactiveColor}
        />
      </Animated.View>
    </View>
  );
}

export default function TabNavigator() {
  const { colors } = useTheme();
  const { compact: compactTabs, bottomInset, tabBarHeight } = useTabBarMetrics();
  const primaryAccent = colors.primary || neon.violet;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const key = route.name as TabKey;
        const tint = TAB_TINT[key] || primaryAccent;
        return {
          tabBarIcon: ({ focused }) => (
            <AnimatedTabIcon
              name={key}
              focused={focused}
              tint={tint}
              inactiveColor={colors.textDim}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[
                styles.tabLabel,
                compactTabs && styles.tabLabelCompact,
                { color: focused ? tint : colors.textDim },
                focused && styles.tabLabelActive,
              ]}
            >
              {TABS[key]?.label || route.name}
            </Text>
          ),
          tabBarHideOnKeyboard: true,
          headerShown: false,
          tabBarStyle: [
            styles.tabBar,
            {
              backgroundColor: alpha(colors.surface, 0.96),
              borderTopColor: alpha(colors.border, 1),
              height: tabBarHeight,
              paddingBottom: bottomInset,
              paddingTop: 6,
            },
          ],
          tabBarItemStyle: [styles.tabBarItem, compactTabs && styles.tabBarItemCompact],
        };
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="FunZone" component={FunZoneScreen} />
      <Tab.Screen name="Tournaments" component={TournamentsScreen} />
      <Tab.Screen name="Search" component={SearchScreen} />
      <Tab.Screen name="Schedule" component={ScheduleScreen} />
      <Tab.Screen name="Forum" component={ForumScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
    paddingTop: 8,
    elevation: 10,
    shadowColor: '#98A2B3',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  tabBarItem: {
    paddingVertical: 2,
    minWidth: 44,
    minHeight: 44,
  },
  tabBarItemCompact: {
    paddingHorizontal: 0,
    paddingVertical: 1,
    minWidth: 40,
  },
  iconStage: {
    width: 40,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeHalo: {
    position: 'absolute',
    width: 36,
    height: 30,
    borderRadius: radius.card,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  tabLabelCompact: { fontSize: 9 },
  tabLabelActive: { fontWeight: '800' },
});

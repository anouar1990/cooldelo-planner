import React, { useRef } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { trackPageView } from './src/lib/analytics';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar, View, StyleSheet, ActivityIndicator, Text, useWindowDimensions, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DashboardScreen from './src/screens/DashboardScreen';
import ProjectsListScreen from './src/screens/ProjectsListScreen';
import AddProjectScreen from './src/screens/AddProjectScreen';
import ProjectDetailsScreen from './src/screens/ProjectDetailsScreen';
import StatsScreen from './src/screens/StatsScreen';
import CostCalculatorScreen from './src/screens/CostCalculatorScreen';
import MaterialsScreen from './src/screens/MaterialsScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import ProductionScreen from './src/screens/ProductionScreen';
import LaserPresetsScreen from './src/screens/LaserPresetsScreen';
import QuoteGeneratorScreen from './src/screens/QuoteGeneratorScreen';
import InvoiceGeneratorScreen from './src/screens/InvoiceGeneratorScreen';
import NestingEstimatorScreen from './src/screens/NestingEstimatorScreen';
import LaserToolsScreen from './src/screens/LaserToolsScreen';
import LaserAiScreen from './src/screens/LaserAiScreen';
import LaserExpertScreen from './src/screens/LaserExpertScreen';
import AuthScreen from './src/screens/AuthScreen';
import DesktopAuthScreen from './src/screens/DesktopAuthScreen';
import PaywallScreen from './src/screens/PaywallScreen';
import MachineProfilesScreen from './src/screens/MachineProfilesScreen';
import TemplatesScreen from './src/screens/TemplatesScreen';
import DesignLibraryScreen from './src/screens/DesignLibraryScreen';
import AdminUploadScreen from './src/screens/AdminUploadScreen';
import ClientsScreen from './src/screens/ClientsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import { SubscriptionProvider } from './src/hooks/useSubscription';
import { ResponsiveTabBar } from './src/components/ResponsiveTabBar';
import { LaserExpertBubble } from './src/components/LaserExpertBubble';
import { ThemeProvider } from './src/context/ThemeContext';
import { LanguageProvider } from './src/context/LanguageContext';
import { WorkshopProvider } from './src/context/WorkshopContext';
import { VerificationProvider } from './src/context/VerificationContext';
import { SidebarProvider, useSidebar } from './src/context/SidebarContext';

const Tab = createBottomTabNavigator();
const DashStack = createNativeStackNavigator();
const ProjectStack = createNativeStackNavigator();

const COLORS = {
  bg: '#111317',
  surface: '#1A1D21',
  border: 'rgba(255,255,255,0.08)',
  primary: '#FE7733',
  textSub: '#8B95A8',
};

function DashboardNavigator() {
  return (
    <DashStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bg } }}>
      <DashStack.Screen name="DashboardMain" component={DashboardScreen} />
      <DashStack.Screen name="ProjectDetails" component={ProjectDetailsScreen} />
      <DashStack.Screen name="Settings" component={SettingsScreen} />
      <DashStack.Screen name="Paywall" component={PaywallScreen} options={{ presentation: 'modal' }} />
    </DashStack.Navigator>
  );
}

function ProjectsNavigator() {
  return (
    <ProjectStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bg } }}>
      <ProjectStack.Screen name="ProjectsList" component={ProjectsListScreen} />
      <ProjectStack.Screen name="AddProject" component={AddProjectScreen} options={{ presentation: 'modal' }} />
      <ProjectStack.Screen name="ProjectDetails" component={ProjectDetailsScreen} />
      <ProjectStack.Screen name="Paywall" component={PaywallScreen} options={{ presentation: 'modal' }} />
      <ProjectStack.Screen name="MachineProfiles" component={MachineProfilesScreen} />
      <ProjectStack.Screen name="Clients" component={ClientsScreen} />
      <ProjectStack.Screen name="Templates" component={TemplatesScreen} />
      <ProjectStack.Screen name="AdminUpload" component={AdminUploadScreen} />
      <ProjectStack.Screen name="Stats" component={StatsScreen} />
      <ProjectStack.Screen name="Settings" component={SettingsScreen} />
    </ProjectStack.Navigator>
  );
}

function MainAppContent() {
  const { isCollapsed } = useSidebar();
  const { width } = useWindowDimensions();
  const isDesktop = width > 768;

  // In desktop mode: 68px when in compact icon rail, 260px when pinned open
  const marginLeft = isDesktop ? (isCollapsed ? 68 : 260) : 0;

  return (
    <Tab.Navigator
      initialRouteName="Dashboard"
      tabBar={(props) => <ResponsiveTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: COLORS.bg,
          marginLeft,
          flex: 1,
          ...Platform.select({
            web: {
              transition: 'margin-left 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
            } as any,
          }),
        }
      }}
    >
      {/* OVERVIEW */}
      <Tab.Screen name="Dashboard" component={DashboardNavigator} />

      {/* PRO TOOLS */}
      <Tab.Screen name="Design Library" component={DesignLibraryScreen} />
      <Tab.Screen name="LaserAI Studio" component={LaserAiScreen} />
      <Tab.Screen name="Laser Tools" component={LaserToolsScreen} />
      <Tab.Screen name="Nesting Estimator" component={NestingEstimatorScreen} />
      <Tab.Screen name="Invoice Generator" component={InvoiceGeneratorScreen} />

      {/* WORKSHOP TOOLS */}
      <Tab.Screen name="Cost Calculator" component={CostCalculatorScreen} />
      <Tab.Screen name="Materials" component={MaterialsScreen} />
      <Tab.Screen name="Orders" component={OrdersScreen} />
      <Tab.Screen name="Production" component={ProductionScreen} />
      <Tab.Screen name="Laser Presets" component={LaserPresetsScreen} />
      <Tab.Screen name="Quote Generator" component={QuoteGeneratorScreen} />
      <Tab.Screen name="Laser Expert" component={LaserExpertScreen} />
    </Tab.Navigator>
  );
}

function AppShell() {
  const { session, loading } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktop = width > 768;
  const navigationRef = useRef<any>(null);
  const routeNameRef = useRef<string | undefined>(undefined);

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <Text style={styles.loadingBrand}>0MACHINE</Text>
        <ActivityIndicator color="#FE7733" size="large" style={{ marginTop: 24 }} />
      </View>
    );
  }

  if (!session) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        {isDesktop ? <DesktopAuthScreen /> : <AuthScreen />}
      </SafeAreaProvider>
    );
  }

  return (
    <LanguageProvider>
      <ThemeProvider>
        <WorkshopProvider>
          <VerificationProvider>
            <SidebarProvider>
              <SafeAreaProvider>
                <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
                <NavigationContainer
                  ref={navigationRef}
                  onReady={() => {
                    routeNameRef.current = navigationRef.current?.getCurrentRoute()?.name;
                    const currentRouteName = routeNameRef.current;
                    if (currentRouteName) trackPageView(currentRouteName);
                  }}
                  onStateChange={async () => {
                    const previousRouteName = routeNameRef.current;
                    const currentRouteName = navigationRef.current?.getCurrentRoute()?.name;
                    
                    if (previousRouteName !== currentRouteName && currentRouteName) {
                      trackPageView(currentRouteName);
                    }
                    routeNameRef.current = currentRouteName;
                  }}
                  theme={{
                    dark: true,
                    colors: {
                      primary: COLORS.primary,
                      background: COLORS.bg,
                      card: COLORS.surface,
                      text: '#FFFFFF',
                      border: COLORS.border,
                      notification: COLORS.primary,
                    },
                    fonts: {
                      regular: { fontFamily: 'System', fontWeight: '400' as const },
                      medium: { fontFamily: 'System', fontWeight: '500' as const },
                      bold: { fontFamily: 'System', fontWeight: '700' as const },
                      heavy: { fontFamily: 'System', fontWeight: '900' as const },
                    },
                  }}
                >
                  <MainAppContent />
                  <LaserExpertBubble onOpenFullScreen={() => navigationRef.current?.navigate('Laser Expert')} />
                </NavigationContainer>
              </SafeAreaProvider>
            </SidebarProvider>
          </VerificationProvider>
        </WorkshopProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SubscriptionProvider>
        <AppShell />
      </SubscriptionProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1, backgroundColor: '#0A0C12',
    justifyContent: 'center', alignItems: 'center',
  },
  loadingBrand: {
    fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: 2,
  },
});

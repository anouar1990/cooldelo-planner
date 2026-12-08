import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { PaymentGatewayId, PublicPaymentGateway } from '../hooks/usePaymentGateways';

interface PaymentGatewaySelectorProps {
  gateways: PublicPaymentGateway[];
  selectedGateway: PaymentGatewayId;
  onSelect: (id: PaymentGatewayId) => void;
}

function getGatewayIcon(id: PaymentGatewayId): string {
  if (id === 'stripe') return '💳';
  if (id === 'paypal') return '🅿️';
  if (id === 'nowpayments') return '₿';
  if (id === 'razorpay') return '⚡';
  return '💳';
}

export function PaymentGatewaySelector({
  gateways,
  selectedGateway,
  onSelect,
}: PaymentGatewaySelectorProps) {
  if (!gateways || gateways.length <= 1) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>CHOOSE PAYMENT METHOD</Text>
      <View style={styles.grid}>
        {gateways.map((gw) => {
          const isSelected = selectedGateway === gw.id;
          return (
            <TouchableOpacity
              key={gw.id}
              style={[styles.pill, isSelected && styles.pillActive]}
              onPress={() => onSelect(gw.id)}
              activeOpacity={0.85}
            >
              <Text style={styles.icon}>{getGatewayIcon(gw.id)}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pillTitle, isSelected && styles.pillTitleActive]} numberOfLines={1}>
                  {gw.short_label || gw.display_name}
                </Text>
                {gw.badge ? (
                  <Text style={styles.pillBadge} numberOfLines={1}>
                    {gw.badge}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    marginBottom: 8,
    width: '100%',
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#94A3B8',
    marginBottom: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    flexGrow: 1,
    minWidth: 135,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#1A1D21',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  pillActive: {
    backgroundColor: 'rgba(254,119,51,0.14)',
    borderColor: '#FE7733',
  },
  icon: {
    fontSize: 16,
  },
  pillTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  pillTitleActive: {
    color: '#FFFFFF',
  },
  pillBadge: {
    fontSize: 10,
    color: '#B1FA63',
    fontWeight: '700',
    marginTop: 1,
  },
});

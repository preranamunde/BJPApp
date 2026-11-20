import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  Linking,
  Alert,
  RefreshControl,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import { getCurrentUserRole } from '../../App';
import TranslatableText from '../components/TranslatableText';

// ============================================================================
// NewsHistoryScreen
//
// Shows past "Latest News" (media_type = LN) items — i.e. everything the
// backend returns for status=history (as opposed to HomeScreen, which only
// shows status=latest).
//
// Navigate here with:
//   navigation.navigate('NewsHistory', { regdMobileNo, userEmail })
//
// If regdMobileNo / userEmail aren't passed (e.g. deep link), it falls back
// to resolving them the same way HomeScreen does, via getCurrentUserRole()
// and the stored OWNER_MOBILE / AppOwnerInfo values.
// ============================================================================

const fontSize = 16;

const HistoryNewsCard = ({ item }) => {
  const newsDate = item.createdAt
    ? new Date(item.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Unknown date';

  return (
    <View style={styles.newsCard}>
      <View style={styles.newsHeaderRow}>
        <View style={styles.newsHeader}>
          <Icon name="campaign" size={20} color="#e16e2b" />
          <TranslatableText
            style={[styles.newsTitle, { fontSize, flex: 1, marginLeft: 8 }]}
          >
            {item.media_header || 'No Title'}
          </TranslatableText>
        </View>
      </View>

      <Text style={[styles.newsDate, { fontSize: fontSize - 2 }]}>
        {newsDate}
      </Text>

      <TranslatableText style={[styles.newsDescription, { fontSize: fontSize - 2 }]}>
        {item.media_narration || 'No description available'}
      </TranslatableText>

      {item.media_url && item.media_url.trim() !== '' && (
        <TouchableOpacity
          style={styles.readMoreButton}
          onPress={() => {
            Linking.openURL(item.media_url).catch((err) => {
              console.error('Failed to open URL:', err);
              Alert.alert('Error', 'Could not open the link');
            });
          }}
          activeOpacity={0.7}
        >
          <TranslatableText style={styles.readMoreText}>Read More</TranslatableText>
          <Icon name="arrow-forward" size={14} color="#e16e2b" />
        </TouchableOpacity>
      )}

      {/* Small status badge, since these are historical (non-latest) items */}
      {item.status ? (
        <View style={styles.statusBadge}>
          <Text style={styles.statusBadgeText}>{String(item.status).toUpperCase()}</Text>
        </View>
      ) : null}
    </View>
  );
};

const NewsHistoryScreen = ({ navigation, route }) => {
  const [historyData, setHistoryData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const getMobileNumberFallback = async () => {
    try {
      const EncryptedStorage = require('react-native-encrypted-storage').default;
      const ownerMobileFromGlobal = global.owner_mobile;
      if (ownerMobileFromGlobal) return ownerMobileFromGlobal;

      const ownerMobileFromStorage = await EncryptedStorage.getItem('OWNER_MOBILE');
      if (ownerMobileFromStorage) return ownerMobileFromStorage;

      const appOwnerInfoStr = await EncryptedStorage.getItem('AppOwnerInfo');
      if (appOwnerInfoStr) {
        const appOwnerInfo = JSON.parse(appOwnerInfoStr);
        const memberIdentifier =
          appOwnerInfo.mobile_no ||
          appOwnerInfo.regdMobileNo ||
          appOwnerInfo.mobile_number ||
          appOwnerInfo.client_mobile;
        if (memberIdentifier) return memberIdentifier;
      }

      return '7702000725';
    } catch (error) {
      console.error('❌ Error resolving mobile number fallback:', error);
      return '7702000725';
    }
  };

  const resolveIdentifiers = async () => {
    const paramMobile = route?.params?.regdMobileNo;
    const paramEmail = route?.params?.userEmail;

    if (paramMobile && paramEmail) {
      return { mobileNo: paramMobile, email: paramEmail };
    }

    const currentUserInfo = await getCurrentUserRole();
    const email = paramEmail || currentUserInfo.loggedin_email || 'default@email.com';
    const mobileNo = paramMobile || (await getMobileNumberFallback());

    return { mobileNo, email };
  };

  const fetchNewsHistory = useCallback(async () => {
    try {
      setErrorMsg(null);
      const { mobileNo, email } = await resolveIdentifiers();
      const baseUrl = await ConfigService.getBaseUrl();

      // ✅ status=history pulls everything that is no longer "latest"
      const endpoint = `${baseUrl}/api/mediacorner/?leader_regd_mobile_no=${encodeURIComponent(
        mobileNo
      )}&user_email_id=${encodeURIComponent(email)}&media_type=LN&status=history`;

      console.log('📰 Fetching News History from:', endpoint);

      const result = await ApiService.authGet(endpoint);

      if (result.success && result.data) {
        let items = [];
        if (Array.isArray(result.data)) {
          items = result.data;
        } else if (result.data.media_items) {
          items = result.data.media_items;
        } else if (result.data.items) {
          items = result.data.items;
        }

        // Most-recent-first, if createdAt is present
        items = [...items].sort((a, b) => {
          const dateA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });

        setHistoryData(items);
      } else {
        setHistoryData([]);
      }
    } catch (error) {
      console.error('❌ Error fetching news history:', error);
      setErrorMsg(error.message || 'Failed to load news history');
      setHistoryData([]);
    }
  }, [route?.params?.regdMobileNo, route?.params?.userEmail]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await fetchNewsHistory();
      setLoading(false);
    };
    load();
  }, [fetchNewsHistory]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchNewsHistory();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#e16e2b']} />
        }
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#e16e2b" />
            <Text style={styles.loadingText}>Loading news history...</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.centerState}>
            <Icon name="error-outline" size={48} color="#e74c3c" />
            <Text style={styles.errorText}>{errorMsg}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={onRefresh}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : historyData.length === 0 ? (
          <View style={styles.centerState}>
            <Icon name="article" size={48} color="#bdc3c7" />
            <Text style={styles.emptyStateText}>No news history available</Text>
          </View>
        ) : (
          historyData.map((item, index) => (
            <HistoryNewsCard key={item._id || item.id || `history-${index}`} item={item} />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { flex: 1, backgroundColor: '#f5f5f5' },
  contentContainer: { padding: 20, paddingBottom: 40 },

  centerState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  loadingText: { marginTop: 10, fontSize: 14, color: '#666' },
  errorText: { marginTop: 10, fontSize: 14, color: '#e74c3c', textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    backgroundColor: '#e16e2b',
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 20,
  },
  retryButtonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  emptyStateText: { marginTop: 10, color: '#999', fontSize: 14 },

  newsCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  newsHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  newsHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  newsTitle: { fontWeight: 'bold', color: '#333' },
  newsDate: { color: '#e16e2b', marginBottom: 8 },
  newsDescription: { color: '#666', lineHeight: 20 },
  readMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  readMoreText: { color: '#e16e2b', fontSize: 14, fontWeight: '600', marginRight: 4 },

  statusBadge: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#ecf0f1',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#7f8c8d',
    letterSpacing: 0.5,
  },
});

export default NewsHistoryScreen;
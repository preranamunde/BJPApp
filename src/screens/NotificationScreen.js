import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import EncryptedStorage from 'react-native-encrypted-storage';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import { getCurrentUserRole } from '../../App';

const PAGE_LIMIT = 20;
const FALLBACK_MOBILE = '7702000725';
const ORANGE = '#e16e2b';

// type -> icon, colours and small tag label
const TYPE_META = {
  media: { icon: 'photo-library', color: '#e16e2b', bg: '#fdeee4', label: 'NEW MEDIA' },
  media_update: { icon: 'edit', color: '#2980b9', bg: '#e6f1fa', label: 'UPDATED' },
  leader_update: { icon: 'account-circle', color: '#27ae60', bg: '#e5f6ec', label: 'LEADER UPDATE' },
};
const DEFAULT_META = { icon: 'notifications', color: '#7f8c8d', bg: '#eef0f0', label: 'NOTIFICATION' };

// filter chips at the top
const FILTERS = [
  { key: 'all', label: 'All', types: null },
  { key: 'media', label: 'Media', types: ['media', 'media_update'] },
  { key: 'leader', label: 'Leader', types: ['leader_update'] },
];

// API sometimes sends the literal text "null" as body
const cleanBody = (body) => {
  if (!body) return '';
  const text = String(body).trim();
  return text.toLowerCase() === 'null' ? '' : text;
};

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

// "Today" / "Yesterday" / "12 Oct 2026"
const dayTitle = (iso) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Earlier';
  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const timeOnly = (iso) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};

// group a (newest-first) list into [{ title, data }]
const groupByDay = (list) => {
  const sections = [];
  list.forEach((n) => {
    const title = dayTitle(n.createdAt);
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(n);
    else sections.push({ title, data: [n] });
  });
  return sections;
};

const SkeletonRow = () => (
  <View style={styles.row}>
    <View style={[styles.avatar, styles.skel]} />
    <View style={styles.rowBody}>
      <View style={[styles.skel, { height: 14, width: '55%', marginBottom: 10 }]} />
      <View style={[styles.skel, { height: 11, width: '90%', marginBottom: 6 }]} />
      <View style={[styles.skel, { height: 11, width: '40%' }]} />
    </View>
  </View>
);

const NotificationScreen = ({ route }) => {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');

  const mountedRef = useRef(true);

  const resolveIdentity = async () => {
    let mobile = route?.params?.regdMobileNo || '';
    let email = route?.params?.userEmail || '';

    if (!mobile) {
      mobile =
        global.owner_mobile ||
        (await EncryptedStorage.getItem('OWNER_MOBILE')) ||
        FALLBACK_MOBILE;
    }
    if (!email) {
      const info = await getCurrentUserRole();
      email = info.loggedin_email || '';
    }
    return { mobile, email };
  };

  // GET {{base_url}}/api/notification?leader_regd_mobile_no=..&user_email_id=..
  const requestPage = async (pageNo) => {
    const { mobile, email } = await resolveIdentity();

    const endpoints = await ConfigService.getApiEndpoints();
    const baseUrl = await ConfigService.getBaseUrl();
    const endpoint =
      (endpoints.notification && endpoints.notification.getAll) ||
      `${baseUrl}/api/notification`;

    const url =
      `${endpoint}?leader_regd_mobile_no=${encodeURIComponent(mobile)}` +
      `&user_email_id=${encodeURIComponent(email)}` +
      `&page=${pageNo}&limit=${PAGE_LIMIT}`;

    console.log('🔔 Fetching notifications:', url);
    const result = await ApiService.authGet(url);

    if (!result.success) {
      throw new Error(result.message || 'Failed to load notifications');
    }

    const data = result.data || {};
    return {
      list: Array.isArray(data.notifications) ? data.notifications : [],
      page: data.page || pageNo,
      totalPages: data.total_pages || 1,
    };
  };

  const loadFirstPage = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await requestPage(1);
      if (!mountedRef.current) return;
      setItems(res.list);
      setPage(res.page);
      setTotalPages(res.totalPages);
    } catch (e) {
      console.error('❌ Notifications error:', e);
      if (mountedRef.current) setError(e.message || 'Failed to load notifications');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const loadMore = async () => {
    if (loadingMore || loading || refreshing || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const res = await requestPage(page + 1);
      if (!mountedRef.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((n) => n._id));
        return [...prev, ...res.list.filter((n) => !seen.has(n._id))];
      });
      setPage(res.page);
      setTotalPages(res.totalPages);
    } catch (e) {
      console.error('❌ Load more error:', e);
    } finally {
      if (mountedRef.current) setLoadingMore(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    loadFirstPage();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // counts per chip + filtered/grouped data
  const counts = useMemo(() => {
    const result = {};
    FILTERS.forEach((f) => {
      result[f.key] = f.types ? items.filter((n) => f.types.includes(n.type)).length : items.length;
    });
    return result;
  }, [items]);

  const sections = useMemo(() => {
    const active = FILTERS.find((f) => f.key === filter);
    const list = active.types ? items.filter((n) => active.types.includes(n.type)) : items;
    return groupByDay(list);
  }, [items, filter]);

  const renderItem = ({ item, index, section }) => {
    const meta = TYPE_META[item.type] || DEFAULT_META;
    const body = cleanBody(item.body);
    const isLast = index === section.data.length - 1;

    return (
      <View style={[styles.row, !isLast && styles.rowDivider]}>
        <View style={[styles.avatar, { backgroundColor: meta.bg }]}>
          <Icon name={meta.icon} size={22} color={meta.color} />
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {item.title || 'Notification'}
            </Text>
            <Text style={styles.rowTime}>{timeOnly(item.createdAt)}</Text>
          </View>

          {!!body && (
            <Text style={styles.rowText} numberOfLines={3}>
              {body}
            </Text>
          )}

          <View style={[styles.tag, { backgroundColor: meta.bg }]}>
            <Text style={[styles.tagText, { color: meta.color }]}>{meta.label}</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderSectionHeader = ({ section }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeaderText}>{section.title}</Text>
    </View>
  );

  const renderChips = () => (
    <View style={styles.chipBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipContent}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setFilter(f.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
              <View style={[styles.chipCount, active && styles.chipCountActive]}>
                <Text style={[styles.chipCountText, active && styles.chipCountTextActive]}>
                  {counts[f.key]}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  // ---------- states ----------

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonList}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <SkeletonRow key={i} />
          ))}
        </View>
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View style={[styles.container, styles.center]}>
        <View style={styles.stateCircle}>
          <Icon name="cloud-off" size={40} color="#e74c3c" />
        </View>
        <Text style={styles.stateTitle}>Something went wrong</Text>
        <Text style={styles.stateText}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => loadFirstPage()} activeOpacity={0.8}>
          <Icon name="refresh" size={18} color="#fff" />
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderChips()}

      <SectionList
        sections={sections}
        keyExtractor={(item, index) => item._id || String(index)}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled
        contentContainerStyle={sections.length === 0 ? styles.emptyList : styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadFirstPage(true)}
            colors={[ORANGE]}
            tintColor={ORANGE}
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <View style={styles.center}>
            <View style={styles.stateCircle}>
              <Icon name="notifications-none" size={40} color="#b0b7bd" />
            </View>
            <Text style={styles.stateTitle}>
              {filter === 'all' ? 'No notifications yet' : 'Nothing here'}
            </Text>
            <Text style={styles.stateText}>
              {filter === 'all'
                ? 'Updates from your leader will show up here.'
                : 'No notifications in this category.'}
            </Text>
          </View>
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator style={styles.footerLoader} color={ORANGE} /> : null
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  list: { paddingBottom: 20 },
  emptyList: { flexGrow: 1 },

  // filter chips
  chipBar: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  chipContent: { paddingHorizontal: 14, paddingVertical: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 20,
    backgroundColor: '#f1f3f4',
    marginRight: 8,
  },
  chipActive: { backgroundColor: ORANGE },
  chipText: { fontSize: 14, fontWeight: '600', color: '#555' },
  chipTextActive: { color: '#fff' },
  chipCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    marginLeft: 8,
    paddingHorizontal: 6,
    backgroundColor: '#dfe3e6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipCountActive: { backgroundColor: 'rgba(255,255,255,0.28)' },
  chipCountText: { fontSize: 12, fontWeight: '700', color: '#555' },
  chipCountTextActive: { color: '#fff' },

  // day headers
  sectionHeader: {
    backgroundColor: '#f7f8f9',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8a949b',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },

  // rows
  row: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fff',
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e3e6e8',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: '#22303b', marginRight: 8 },
  rowTime: { fontSize: 12, color: '#9aa3a9' },
  rowText: { fontSize: 14, color: '#5d6a73', lineHeight: 20, marginTop: 4 },
  tag: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },

  // skeleton
  skeletonList: { paddingTop: 6 },
  skel: { backgroundColor: '#eceff1', borderRadius: 6 },

  // empty / error
  stateCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#f3f5f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  stateTitle: { fontSize: 18, fontWeight: '700', color: '#22303b', marginBottom: 6 },
  stateText: { fontSize: 14, color: '#8a949b', textAlign: 'center', lineHeight: 20 },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ORANGE,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 24,
    marginTop: 20,
  },
  retryText: { color: '#fff', fontSize: 15, fontWeight: '700', marginLeft: 6 },
  footerLoader: { paddingVertical: 16 },
});

export default NotificationScreen;
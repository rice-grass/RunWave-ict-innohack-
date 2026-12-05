import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

class KakaoMapService {
  constructor() {
    this.restApiKey = process.env.KAKAO_REST_API_KEY;
    this.tmapApiKey = process.env.TMAP_API_KEY;
    this.localApiUrl = 'https://dapi.kakao.com/v2/local';
    this.naviApiUrl = 'https://apis-navi.kakaomobility.com/v1';
    this.tmapApiUrl = 'https://apis.openapi.sk.com/tmap/routes';
  }

  /**
   * 카카오 Local API로 주소 검색
   * @param {string} query - 검색어
   * @param {Object} options - 추가 옵션
   * @returns {Promise<Object>} 검색 결과
   */
  async searchAddress(query, options = {}) {
    try {
      const response = await axios.get(`${this.localApiUrl}/search/address.json`, {
        headers: {
          Authorization: `KakaoAK ${this.restApiKey}`
        },
        params: {
          query,
          size: options.size || 10,
          page: options.page || 1
        }
      });

      return response.data;
    } catch (error) {
      console.error('Error searching address:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * 카카오 Local API로 키워드 검색
   * @param {string} query - 검색어
   * @param {Object} options - 좌표, 반경 등
   * @returns {Promise<Object>} 검색 결과
   */
  async searchKeyword(query, options = {}) {
    try {
      const response = await axios.get(`${this.localApiUrl}/search/keyword.json`, {
        headers: {
          Authorization: `KakaoAK ${this.restApiKey}`
        },
        params: {
          query,
          x: options.x,
          y: options.y,
          radius: options.radius,
          category_group_code: options.category_group_code,
          size: options.size || 15
        }
      });

      return response.data;
    } catch (error) {
      console.error('Error searching keyword:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * 카카오 Local API로 카테고리 검색
   * @param {string} categoryGroupCode - 카테고리 그룹 코드
   * @param {Object} options - 좌표, 반경 등
   * @returns {Promise<Object>} 검색 결과
   */
  async searchCategory(categoryGroupCode, options = {}) {
    try {
      const response = await axios.get(`${this.localApiUrl}/search/category.json`, {
        headers: {
          Authorization: `KakaoAK ${this.restApiKey}`
        },
        params: {
          category_group_code: categoryGroupCode,
          x: options.x,
          y: options.y,
          radius: options.radius,
          size: options.size || 15
        }
      });

      return response.data;
    } catch (error) {
      console.error('Error searching category:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * 카카오 Local API로 좌표 -> 행정동 정보 조회
   * @param {number} lat
   * @param {number} lng
   * @returns {Promise<Object>} 행정동 정보
   */
  async getRegionByCoords(lat, lng) {
    try {
      const response = await axios.get(`${this.localApiUrl}/geo/coord2address.json`, {
        headers: {
          Authorization: `KakaoAK ${this.restApiKey}`
        },
        params: {
          x: lng,
          y: lat
        }
      });

      if (response.data.documents && response.data.documents.length > 0) {
        const doc = response.data.documents[0];
        return {
          address: doc.address?.address_name || '주소 없음',
          roadAddress: doc.road_address?.address_name || '',
          region: doc.address?.region_2depth_name || '부산'
        };
      }
      return { address: '주소 없음', roadAddress: '', region: '부산' };
    } catch (error) {
      console.error('Error getting region by coords:', error.response?.data || error.message);
      return { address: '주소 없음', roadAddress: '', region: '부산' };
    }
  }

  /**
   * 카카오 도보 길찾기 API 호출
   * @param {Object} start - 시작 좌표 { lat, lng }
   * @param {Object} end - 도착 좌표 { lat, lng }
   * @param {Array} waypoints - 경유지 배열 [{ lat, lng }]
   * @returns {Promise<Object>} 경로 정보
   */
  async getWalkingRoute(start, end, waypoints = []) {
    try {
      console.log('🚶 Calling Kakao Mobility Walking Route API...');
      console.log('Start:', start);
      console.log('End:', end);
      console.log('Waypoints:', waypoints.length);

      // 카카오 Directions API (POST 방식)
      const waypointsArray = waypoints && waypoints.length > 0
        ? waypoints.map(wp => ({ x: wp.lng, y: wp.lat, name: wp.name || '경유지' }))
        : [];

      const response = await axios.post(
        'https://apis-navi.kakaomobility.com/v1/directions',
        {
          origin: {
            x: start.lng,
            y: start.lat
          },
          destination: {
            x: end.lng,
            y: end.lat
          },
          waypoints: waypointsArray,
          priority: 'RECOMMEND',
          car_fuel: 'GASOLINE',
          car_hipass: false,
          alternatives: false,
          road_details: false
        },
        {
          headers: {
            Authorization: `KakaoAK ${this.restApiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const routes = response.data.routes;
      if (!routes || routes.length === 0) {
        console.warn('No routes found from Kakao Walking API');
        return { success: false, reason: 'NO_ROUTE' };
      }

      const route = routes[0];
      const sections = route.sections || [];

      const points = [];
      let totalDistance = 0;
      let totalDuration = 0;

      sections.forEach(section => {
        const roads = section.roads || [];
        roads.forEach(road => {
          const vertexes = road.vertexes || [];
          for (let i = 0; i < vertexes.length; i += 2) {
            const lng = vertexes[i];
            const lat = vertexes[i + 1];
            points.push({ lat, lng });
          }
          totalDistance += road.distance || 0;
          totalDuration += road.duration || 0;
        });
      });

      if (points.length === 0) {
        console.warn('No route points found, using direct line');
        return { success: false, reason: 'NO_POINTS' };
      }

      console.log(
        `✅ Kakao walking route: ${points.length} points, ${(totalDistance / 1000).toFixed(1)}km`
      );

      return {
        success: true,
        points,
        distance: totalDistance,
        duration: totalDuration
      };
    } catch (error) {
      console.error(
        'Error getting walking route from Kakao:',
        error.response?.data || error.message
      );
      return { success: false, reason: 'ERROR', error: error.message };
    }
  }

  /**
   * Tmap 보행자 경로 API 호출
   * @param {Object} start - 시작 좌표 { lat, lng }
   * @param {Object} end - 도착 좌표 { lat, lng }
   * @param {Array} waypoints - 경유지 배열 [{ lat, lng }]
   * @returns {Promise<Object>} 경로 정보
   */
  async getTmapWalkingRoute(start, end, waypoints = []) {
    try {
      console.log('🚶 Calling Tmap Pedestrian Route API...');
      console.log('Start:', start);
      console.log('End:', end);
      console.log('Waypoints:', waypoints.length);

      const startX = start.lng;
      const startY = start.lat;
      const endX = end.lng;
      const endY = end.lat;

      const passList = waypoints
        .map(wp => `${wp.lng},${wp.lat}`)
        .join('_');

      const response = await axios.post(
        `${this.tmapApiUrl}/pedestrian`,
        {
          startX,
          startY,
          endX,
          endY,
          passList,
          reqCoordType: 'WGS84GEO',
          resCoordType: 'WGS84GEO',
          startName: '출발지',
          endName: '도착지'
        },
        {
          headers: {
            'Content-Type': 'application/json',
            appKey: this.tmapApiKey
          }
        }
      );

      const features = response.data.features || [];
      const points = [];
      let totalDistance = 0;
      let totalDuration = 0;

      features.forEach(feature => {
        const geometry = feature.geometry;
        const properties = feature.properties;

        if (geometry.type === 'LineString') {
          geometry.coordinates.forEach(coord => {
            const [lng, lat] = coord;
            points.push({ lat, lng });
          });
        }

        if (properties) {
          totalDistance += properties.distance || 0;
          totalDuration += properties.time || 0;
        }
      });

      const centerLat =
        points.reduce((sum, p) => sum + p.lat, 0) / points.length;
      const centerLng =
        points.reduce((sum, p) => sum + p.lng, 0) / points.length;

      console.log(
        `✅ Tmap route: ${points.length} points, ${(totalDistance / 1000).toFixed(
          1
        )}km`
      );

      return {
        success: true,
        points,
        distance: totalDistance,
        duration: totalDuration,
        center: { lat: centerLat, lng: centerLng }
      };
    } catch (error) {
      console.error(
        'Error getting walking route from Tmap:',
        error.response?.data || error.message
      );
      return { success: false, reason: 'ERROR', error: error.message };
    }
  }

  /**
   * 러닝 코스 생성을 위한 통합 경로 생성 함수
   * - Tmap 우선 사용, 실패 시 Kakao Navi 사용
   * @param {Object} start - 시작 좌표 { lat, lng }
   * @param {Object} end - 도착 좌표 { lat, lng }
   * @param {Array} waypoints - 경유지 배열 [{ lat, lng }]
   * @returns {Promise<Object>} 경로 정보
   */
  async getBestWalkingRoute(start, end, waypoints = []) {
    // 1. Tmap 먼저 시도
    const tmapRoute = await this.getTmapWalkingRoute(start, end, waypoints);
    if (tmapRoute.success && tmapRoute.points && tmapRoute.points.length > 0) {
      console.log('✅ Using Tmap route');
      return tmapRoute;
    }

    // 2. 실패 시 Kakao Navi 사용
    const kakaoRoute = await this.getWalkingRoute(start, end, waypoints);
    if (kakaoRoute.success && kakaoRoute.points && kakaoRoute.points.length > 0) {
      console.log('✅ Using Kakao route');
      return kakaoRoute;
    }

    console.warn('⚠️ No valid route found from both Tmap and Kakao. Using fallback.');
    return {
      success: false,
      points: [],
      distance: 0,
      duration: 0,
      center: { lat: start.lat, lng: start.lng }
    };
  }

  /**
   * 러닝용 순환 코스 생성 (start -> waypoints... -> start)
   * @param {Object} start - 시작 좌표
   * @param {Object} end - 도착 좌표 (순환이면 start와 동일)
   * @param {Array} waypoints - 경유지 배열
   * @param {string} targetDistance - 목표 거리 (예: '5km')
   * @returns {Promise<Object>} 경로 정보
   */
  async generateRunningRoute(start, end, waypoints = [], targetDistance = '5km') {
    try {
      console.log('🗺️ Generating walking route with Kakao API...');
      console.log('Start:', start);
      console.log('Waypoints:', waypoints.length);

      // 순환 코스를 위해 경유지들을 순서대로 연결
      const segments = [];
      let currentPoint = start;
      const allWaypoints = [...waypoints];

      // 순환을 위해 마지막에 시작점 추가
      if (end.lat === start.lat && end.lng === start.lng) {
        // 이미 순환 코스
      } else {
        allWaypoints.push(end);
      }

      let totalDistance = 0;
      let totalDuration = 0;
      const allRoutePoints = [];

      // 경유지가 너무 많으면 일부만 사용 (카카오 API 제한)
      const selectedWaypoints = allWaypoints.length > 3
        ? [allWaypoints[0], allWaypoints[Math.floor(allWaypoints.length / 2)], allWaypoints[allWaypoints.length - 1]]
        : allWaypoints;

      for (let i = 0; i < selectedWaypoints.length; i++) {
        const nextPoint = selectedWaypoints[i];

        console.log(`🚶 Fetching route segment ${i + 1}/${selectedWaypoints.length}...`);

        // 카카오 도보 경로 API 호출
        const segmentRoute = await this.getWalkingRoute(currentPoint, nextPoint, []);

        if (segmentRoute.success && segmentRoute.points && segmentRoute.points.length > 0) {
          segments.push(segmentRoute);
          totalDistance += segmentRoute.distance || 0;
          totalDuration += segmentRoute.duration || 0;

          // 포인트 연결 (중복 제거)
          if (allRoutePoints.length === 0) {
            allRoutePoints.push(...segmentRoute.points);
          } else {
            const lastPoint = allRoutePoints[allRoutePoints.length - 1];
            const newPoints = segmentRoute.points.filter(
              p => p.lat !== lastPoint.lat || p.lng !== lastPoint.lng
            );
            allRoutePoints.push(...newPoints);
          }
        } else {
          console.warn(`⚠️ Failed to get route segment ${i + 1}`);
          // 실패한 경우 대략적인 직선 경로로 대체
          allRoutePoints.push({
            lat: nextPoint.lat,
            lng: nextPoint.lng
          });
          totalDistance += this.estimateDistance(currentPoint.lat, currentPoint.lng, nextPoint.lat, nextPoint.lng) * 1000; // km to meters
        }

        currentPoint = nextPoint;
      }

      // 마지막: 시작점으로 돌아오기 (순환)
      if (allWaypoints.length > 0) {
        const lastWaypoint = allWaypoints[allWaypoints.length - 1];
        if (lastWaypoint.lat !== start.lat || lastWaypoint.lng !== start.lng) {
          console.log('🔄 Creating return route to start...');
          const returnRoute = await this.getWalkingRoute(lastWaypoint, start, []);

          if (returnRoute.success && returnRoute.points && returnRoute.points.length > 0) {
            totalDistance += returnRoute.distance || 0;
            totalDuration += returnRoute.duration || 0;

            const lastPoint = allRoutePoints[allRoutePoints.length - 1];
            const newPoints = returnRoute.points.filter(
              p => p.lat !== lastPoint.lat || p.lng !== lastPoint.lng
            );
            allRoutePoints.push(...newPoints);
          } else {
            console.warn('⚠️ Failed to get return route, using fallback straight line');
            allRoutePoints.push(start);
            totalDistance += this.estimateDistance(
              lastWaypoint.lat,
              lastWaypoint.lng,
              start.lat,
              start.lng
            ) * 1000;
          }
        }
      }

      // 중심점 계산
      const centerLat =
        allRoutePoints.reduce((sum, p) => sum + p.lat, 0) / allRoutePoints.length;
      const centerLng =
        allRoutePoints.reduce((sum, p) => sum + p.lng, 0) / allRoutePoints.length;

      console.log(`✅ Route generated: ${allRoutePoints.length} points, ${(totalDistance / 1000).toFixed(1)}km`);

      return {
        route: allRoutePoints,        // 경로 포인트 배열
        waypoints: allRoutePoints,    // waypoints도 유지 (호환성)
        center: { lat: centerLat, lng: centerLng },
        totalDistance: `${(totalDistance / 1000).toFixed(1)}km`,
        duration: `${Math.round(totalDuration / 60)}분`,
        elevation: this.estimateElevation(allRoutePoints) + 'm',
        routeType: 'walking', // 도보 경로
      };
    } catch (error) {
      console.error('Error generating running route with Kakao API:', error);

      // Fallback: 시작점과 경유지만으로 간단한 경로
      const allRoutePoints = [start, ...waypoints, end];
      const totalDistance = this.estimateTotalDistance(allRoutePoints);
      const centerLat =
        allRoutePoints.reduce((sum, p) => sum + p.lat, 0) / allRoutePoints.length;
      const centerLng =
        allRoutePoints.reduce((sum, p) => sum + p.lng, 0) / allRoutePoints.length;

      return {
        route: allRoutePoints,
        waypoints: allRoutePoints,
        center: { lat: centerLat, lng: centerLng },
        totalDistance: `${totalDistance.toFixed(1)}km`,
        duration: 'N/A',
        elevation: this.estimateElevation(allRoutePoints) + 'm',
        routeType: 'walking',
      };
    }
  }

  /**
   * 거리 기반 왕복 코스 포인트 생성 (start -> midpoint -> start)
   * @param {Object} userLocation - 사용자 위치 { lat, lng, name }
   * @param {string} themeId - 테마 ID
   * @param {number} distanceValue - 목표 거리 (km)
   * @param {number} variationIndex - 코스 변형 인덱스 (0,1,2 등)
   * @param {Object} markerLimits - 마커 제한 정보
   * @returns {Promise<Array>} 중간 지점 포함한 포인트 배열
   */
  async generatePointsFromLocation(userLocation, themeId, distanceValue = 5.0, variationIndex = 0, markerLimits = null) {
    const startLat = userLocation.lat;
    const startLng = userLocation.lng;

    console.log(`🔍 Generating route variation ${variationIndex} (start -> midpoint -> start)`);
    console.log(`📏 Target Distance: ${distanceValue}km`);
    console.log(`📍 Start Location: ${startLat}, ${startLng}`);

    try {
      // 왕복 거리를 고려하여 중간지점까지의 거리 계산 (전체 거리의 절반)
      const halfDistanceKm = distanceValue / 2;

      // 1km = 대략 0.009도 (위도), 0.011도 (경도, 부산 기준)
      const latDegreePerKm = 0.009;
      const lngDegreePerKm = 0.011;

      // variationIndex에 따라 방향 변경
      const directionOptions = [
        { name: '북쪽', latFactor: 1, lngFactor: 0 },
        { name: '동남쪽', latFactor: -0.5, lngFactor: 0.866 },
        { name: '서남쪽', latFactor: -0.5, lngFactor: -0.866 }
      ];

      const direction = directionOptions[variationIndex % directionOptions.length];

      // 중간 지점 계산
      const midPointLat = startLat + halfDistanceKm * latDegreePerKm * direction.latFactor;
      const midPointLng = startLng + halfDistanceKm * lngDegreePerKm * direction.lngFactor;

      const points = [
        {
          lat: startLat,
          lng: startLng,
          name: userLocation.name || '출발지',
          type: 'start'
        },
        {
          lat: midPointLat,
          lng: midPointLng,
          name: `${direction.name} 방향 중간지점`,
          type: 'midpoint'
        }
      ];

      console.log(`✅ Generated route to ${direction.name} direction`);
      console.log(`   Start: (${startLat.toFixed(5)}, ${startLng.toFixed(5)})`);
      console.log(`   Midpoint: (${midPointLat.toFixed(5)}, ${midPointLng.toFixed(5)})`);

      return points;
    } catch (error) {
      console.error('Error generating distance-based points:', error);
      // Fallback: 간단한 직선 경로
      return [
        { lat: startLat, lng: startLng, name: userLocation.name || '출발지', type: 'start' },
        { lat: startLat + 0.01, lng: startLng + 0.01, name: '중간지점', type: 'midpoint' }
      ];
    }
  }

  /**
   * 가장 가까운 POI 찾기 (사용 안 할 수도 있음)
   */
  findClosestPlace(places, targetDistance) {
    if (!places || places.length === 0) return null;

    const target = targetDistance * 1000; // km -> m
    let bestPlace = null;
    let bestDiff = Infinity;

    for (const place of places) {
      const distance = parseFloat(place.distance || 0);
      const diff = Math.abs(distance - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestPlace = place;
      }
    }

    return bestPlace;
  }

  /**
   * 두 좌표 간 대략적인 거리(km) 계산 (Haversine 간략 버전)
   */
  estimateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // 지구 반지름 (km)
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLng = (lng2 - lng1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * (Math.PI / 180)) *
        Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLng / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * 고도(대략적인 값) 추정 (현재는 단순 상수 반환 또는 경로 길이 기반)
   */
  estimateElevation(points) {
    if (!points || points.length === 0) return 0;
    // TODO: 향후 실제 고도 API 연동
    return Math.round(points.length / 10);
  }

  /**
   * 전체 경로의 총 거리(km) 추정
   */
  estimateTotalDistance(points) {
    if (!points || points.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      total += this.estimateDistance(
        points[i].lat,
        points[i].lng,
        points[i + 1].lat,
        points[i + 1].lng
      );
    }
    return total;
  }

  /**
   * 순환 경로 생성 (출발지 = 도착지)
   * @param {Object} startLocation - 시작 위치 {lat, lng, name}
   * @param {number} targetDistance - 목표 거리 (km)
   * @param {number} variationIndex - 코스 변형 인덱스 (0, 1, 2)
   * @returns {Object} {route, waypoints, actualDistance}
   */
  async generateCircularRoute(startLocation, targetDistance, variationIndex = 0) {
    const startLat = startLocation.lat;
    const startLng = startLocation.lng;

    console.log(`\n🎯 목표 거리 ${targetDistance.toFixed(1)}km 왕복 경로 생성 (코스 ${variationIndex + 1})`);

    try {
      // 각 코스마다 다른 방향 설정
      const randomAngles = [45, 135, 225, 315, 90, 180, 270, 0];
      const baseAngle = randomAngles[variationIndex % randomAngles.length];
      const angleVariation = (Math.random() - 0.5) * 30;
      const finalAngle = (baseAngle + angleVariation) * Math.PI / 180;

      // 2개의 경유지만 설정
      const waypoints = [];
      const halfDistance = targetDistance / 3; // 3등분 (출발-경유1-경유2-출발)

      console.log(`🔍 2개의 경유지 검색 중...`);

      // 경유지 1: 목표 방향의 1/3 지점
      const wp1Lat = startLat + (halfDistance / 111) * Math.cos(finalAngle);
      const wp1Lng = startLng + (halfDistance / (111 * Math.cos(startLat * Math.PI / 180))) * Math.sin(finalAngle);

      // 경유지 2: 목표 방향의 2/3 지점 (약간 옆으로)
      const wp2Angle = finalAngle + (Math.PI / 6); // 30도 옆
      const wp2Lat = startLat + (halfDistance * 2 / 111) * Math.cos(wp2Angle);
      const wp2Lng = startLng + (halfDistance * 2 / (111 * Math.cos(startLat * Math.PI / 180))) * Math.sin(wp2Angle);

      // 실제 장소 검색 시도
      const categories = ['CE7', 'CS2']; // 카페, 편의점

      for (let i = 0; i < 2; i++) {
        const wpLat = i === 0 ? wp1Lat : wp2Lat;
        const wpLng = i === 0 ? wp1Lng : wp2Lng;

        try {
          const category = categories[i % categories.length];
          const places = await this.searchNearbyPlaces(wpLat, wpLng, category, 300);

          if (places && places.length > 0) {
            const randomPlace = places[Math.floor(Math.random() * Math.min(3, places.length))];
            waypoints.push({
              lat: parseFloat(randomPlace.y),
              lng: parseFloat(randomPlace.x),
              name: randomPlace.place_name
            });
            console.log(`  ✅ 경유지 ${i + 1}: ${randomPlace.place_name}`);
          } else {
            waypoints.push({
              lat: wpLat,
              lng: wpLng,
              name: `경유지 ${i + 1}`
            });
            console.log(`  📍 경유지 ${i + 1}: 좌표 기반`);
          }
        } catch (err) {
          waypoints.push({
            lat: wpLat,
            lng: wpLng,
            name: `경유지 ${i + 1}`
          });
        }
      }

      // 카카오 Directions API로 실제 도로 경로 생성
      console.log('🗺️ 카카오 Directions API로 도로 경로 생성 중...');

      const routeResult = await this.getWalkingRoute(
        startLocation,
        startLocation, // 순환이므로 출발지=도착지
        waypoints
      );

      if (routeResult.success && routeResult.points && routeResult.points.length > 10) {
        console.log(`✅ API 경로: ${routeResult.points.length}개 포인트, ${(routeResult.distance / 1000).toFixed(1)}km`);
        return {
          route: routeResult.points,
          waypoints: waypoints,
          actualDistance: (routeResult.distance / 1000).toFixed(1)
        };
      }

      // API 실패 시 Fallback
      console.log('⚠️ API 실패, Fallback 사용');
      const routePoints = [];
      let totalDistance = 0;

      routePoints.push({ lat: startLat, lng: startLng });
      let currentPoint = startLocation;
      const allPoints = [...waypoints, startLocation];

      for (let i = 0; i < allPoints.length; i++) {
        const nextPoint = allPoints[i];
        const segmentRoute = await this.getWalkingRouteFallback(currentPoint, nextPoint, []);

        if (segmentRoute.success && segmentRoute.points) {
          const newPoints = segmentRoute.points.slice(1);
          routePoints.push(...newPoints);
          totalDistance += segmentRoute.distance || 0;
        }

        currentPoint = nextPoint;
      }

      const actualDistance = (totalDistance / 1000).toFixed(1);
      console.log(`✅ Fallback 경로: 총 ${routePoints.length}개 포인트, ${actualDistance}km\n`);

      return {
        route: routePoints,
        waypoints: waypoints,
        actualDistance: actualDistance
      };
    } catch (error) {
      console.error('❌ 경로 생성 실패:', error.message);
      return this.generateFallbackCircularRoute(startLocation, targetDistance, variationIndex);
    }
  }

  /**
   * 카카오 Local API로 주변 장소 검색
   */
  async searchNearbyPlaces(lat, lng, category, radius = 1000) {
    try {
      const response = await axios.get(`${this.localApiUrl}/search/category.json`, {
        headers: {
          Authorization: `KakaoAK ${this.restApiKey}`
        },
        params: {
          category_group_code: category,
          x: lng,
          y: lat,
          radius: radius,
          size: 15
        }
      });

      return response.data.documents || [];
    } catch (error) {
      console.error('장소 검색 실패:', error.message);
      return [];
    }
  }

  /**
   * Fallback: 두 지점 사이를 부드럽게 연결하는 경로 생성
   * @param {Object} origin - 출발지 { lat, lng }
   * @param {Object} destination - 목적지 { lat, lng }
   * @param {Array} waypoints - 경유지 (사용하지 않음)
   * @returns {Promise<Object>} 경로 정보
   */
  async getWalkingRouteFallback(origin, destination, waypoints = []) {
    try {
      console.log('🔧 Fallback: 상세한 경로 생성 중...');
      const allPoints = [];
      allPoints.push({ lat: origin.lat, lng: origin.lng });

      let currentPoint = origin;
      const allWaypoints = waypoints.length > 0 ? waypoints : [];
      allWaypoints.push(destination);

      allWaypoints.forEach(nextPoint => {
        const latDiff = nextPoint.lat - currentPoint.lat;
        const lngDiff = nextPoint.lng - currentPoint.lng;
        const numPoints = 100; // 부드러운 곡선을 위해 100개 포인트

        for (let i = 1; i <= numPoints; i++) {
          const ratio = i / numPoints;
          const lat = currentPoint.lat + latDiff * ratio;
          const lng = currentPoint.lng + lngDiff * ratio;
          allPoints.push({ lat, lng });
        }
        currentPoint = nextPoint;
      });

      // 거리 계산
      let totalDistance = 0;
      for (let i = 1; i < allPoints.length; i++) {
        const prev = allPoints[i - 1];
        const curr = allPoints[i];
        totalDistance += this.estimateDistance(prev.lat, prev.lng, curr.lat, curr.lng);
      }

      const duration = Math.round((totalDistance / 5) * 60); // 5km/h 기준 분 단위

      console.log(`✅ Fallback 경로: ${allPoints.length}개 포인트, ${totalDistance.toFixed(2)}km`);

      return {
        success: true,
        distance: totalDistance * 1000, // meters
        duration: duration,
        points: allPoints
      };
    } catch (error) {
      console.error('❌ Fallback 경로 생성 실패:', error.message);
      return { success: false, points: [], distance: 0, duration: 0 };
    }
  }

  /**
   * Fallback: 상세한 원형 경로 생성
   */
  generateFallbackCircularRoute(startLocation, targetDistance, variationIndex = 0) {
    console.log('🔧 Fallback 모드: 상세한 원형 경로 생성 중...');

    const startLat = startLocation.lat;
    const startLng = startLocation.lng;
    const baseAngle = variationIndex * 120;
    const radiusKm = targetDistance / (2 * Math.PI);
    const numPoints = 100; // 부드러운 곡선을 위해 많은 포인트 생성

    const points = [];
    for (let i = 0; i <= numPoints; i++) {
      const angle = (baseAngle + (i * 360 / numPoints)) * Math.PI / 180;
      const latOffset = (radiusKm / 111) * Math.cos(angle);
      const lngOffset = (radiusKm / (111 * Math.cos(startLat * Math.PI / 180))) * Math.sin(angle);

      points.push({
        lat: startLat + latOffset,
        lng: startLng + lngOffset
      });
    }

    // 시작점으로 돌아오기
    points.push({
      lat: startLat,
      lng: startLng
    });

    const actualDistance = this.estimateTotalDistance(points);

    console.log(`✅ Fallback 경로 생성: ${points.length}개 포인트, ${actualDistance.toFixed(1)}km`);

    return {
      route: points,
      waypoints: [],
      actualDistance: actualDistance.toFixed(1)
    };
  }
}

// Singleton pattern
let kakaoMapServiceInstance = null;

export const getKakaoMapService = () => {
  if (!kakaoMapServiceInstance) {
    kakaoMapServiceInstance = new KakaoMapService();
  }
  return kakaoMapServiceInstance;
};

export default getKakaoMapService;

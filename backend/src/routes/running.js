import express from 'express';
import multer from 'multer';
import getUpstageService from '../services/upstageService.js';
import getPublicDataService from '../services/publicDataService.js';
import getKakaoMapService from '../services/kakaoMapService.js';
import getPhotoService from '../services/photoService.js';
import { getOpenAIService } from '../services/openaiService.js';
import localDataService from '../services/localDataService.js';
import runningConfig from '../config/runningThemes.js';

const router = express.Router();

/**
 * 거리별 마커 개수 임계값 계산
 * @param {number} distanceKm - 거리 (km)
 * @returns {Object} 관광지 및 음식점 개수 제한
 */
function calculateMarkerLimits(distanceKm) {
  // 1km당 관광지 1개, 음식점 1-3개
  const touristSpots = Math.max(1, Math.floor(distanceKm / 3)); // 3km당 1개
  const restaurants = Math.max(1, Math.min(3, Math.floor(distanceKm / 2))); // 2km당 1개, 최대 3개

  return {
    touristSpots,
    restaurants,
    waypoints: Math.max(2, Math.min(5, Math.floor(distanceKm / 2))) // 경유지: 최소 2개, 최대 5개
  };
}

// Multer 설정 (메모리 스토리지)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB
  },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new Error('이미지 파일만 업로드 가능합니다.'));
    } else {
      cb(null, true);
    }
  }
});

// 서비스 인스턴스 초기화
const upstageService = getUpstageService();
const publicDataService = getPublicDataService();
const kakaoMapService = getKakaoMapService();
const photoService = getPhotoService();
const openaiService = getOpenAIService();

/**
 * GET /api/running/themes
 * 러닝 테마 목록 가져오기
 */
router.get('/themes', (req, res) => {
  try {
    res.json({
      success: true,
      data: runningConfig.runningThemes
    });
  } catch (error) {
    console.error('Error getting themes:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/difficulties
 * 난이도 목록 가져오기
 */
router.get('/difficulties', (req, res) => {
  try {
    res.json({
      success: true,
      data: runningConfig.difficulties
    });
  } catch (error) {
    console.error('Error getting difficulties:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/distances
 * 거리 옵션 목록 가져오기
 */
router.get('/distances', (req, res) => {
  try {
    res.json({
      success: true,
      data: runningConfig.distances
    });
  } catch (error) {
    console.error('Error getting distances:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/running/generate-course
 * 러닝 코스 생성 (여러 개의 코스 추천)
 */

router.post('/generate-course', async (req, res) => {
  try {
    const { district, theme, distance, difficulty, startLocation } = req.body;

    console.log('📍 === 코스 생성 요청 수신 ===');
    console.log('받은 데이터:', { district, theme, distance, difficulty });
    console.log('🌍 실시간 위치:', startLocation);

    // 1. 테마 및 난이도 정보 찾기
    const themeInfo = runningConfig.runningThemes.find(t => t.id === theme);
    let difficultyInfo = runningConfig.difficulties.find(d => d.id === difficulty);

    // distance가 "5.0km" 형식이면 파싱
    let distanceValue = parseFloat(distance);
    if (isNaN(distanceValue)) {
      distanceValue = parseFloat(String(distance).replace('km', ''));
    }

    // 거리에 맞는 distanceInfo 찾기 또는 생성
    let distanceInfo = runningConfig.distances.find(d => d.value === Math.round(distanceValue));
    if (!distanceInfo) {
      distanceInfo = {
        id: `${distanceValue}km`,
        label: `${distanceValue}km`,
        value: distanceValue,
        duration: `${Math.round(distanceValue * 6)}-${Math.round(distanceValue * 7)}분`,
        calories: `~${Math.round(distanceValue * 50)}kcal`
      };
    }

    if (!themeInfo) {
      return res.status(400).json({
        success: false,
        error: '유효하지 않은 테마입니다.'
      });
    }

    if (!difficultyInfo) {
      difficultyInfo = runningConfig.difficulties[1]; // 기본: 중급
    }

    // 실시간 위치 정보 체크
    if (!startLocation || !startLocation.lat || !startLocation.lng) {
      return res.status(400).json({
        success: false,
        error: '실시간 위치 정보가 필요합니다. 위치 권한을 확인해주세요.'
      });
    }

    const userStartLocation = {
      lat: startLocation.lat,
      lng: startLocation.lng,
      name: startLocation.name || '현재 위치'
    };

    console.log('✅ 실시간 위치 사용:', userStartLocation);

    const numCourses = 3;
    const courses = [];

    // A/B/C 코스 생성 (거리 기반 순환 경로)
    for (let i = 0; i < numCourses; i++) {
      try {
        const courseVariations = ['A', 'B', 'C'];
        const courseDistances = [
          distanceValue * 0.7,  // 코스 A: 70% 거리
          distanceValue,         // 코스 B: 100% 거리
          distanceValue * 1.3    // 코스 C: 130% 거리
        ];

        const targetDistance = courseDistances[i];
        console.log(`📏 코스 ${courseVariations[i]}: 목표 거리 ${targetDistance.toFixed(1)}km`);

        // 경유지 없이 출발지에서 시작하여 출발지로 돌아오는 순환 경로 생성
        const route = await kakaoMapService.generateCircularRoute(
          userStartLocation,
          targetDistance,
          i // variation index
        );

        // 코스 이름 생성
        const courseName = `${themeInfo.label} ${distanceInfo.label} 코스 ${courseVariations[i]}`;

        // 태그 생성
        const tags = [
          `#${themeInfo.label}`,
          `#${distanceInfo.label}`,
          `#${difficultyInfo.label}`
        ];

        // 코스 데이터 구성
        courses.push({
          id: i + 1,
          name: courseName,
          theme: themeInfo.label,
          themeId: theme,
          distance: `${targetDistance.toFixed(1)}km`,
          difficulty: difficultyInfo.label,
          time: `${Math.round(targetDistance * 6)}-${Math.round(targetDistance * 7)}분`,
          calories: `~${Math.round(targetDistance * 50)}kcal`,
          route: route.route || [],
          waypoints: route.waypoints || [],
          tags,
          generatedAt: new Date().toISOString()
        });

        console.log(`✅ 코스 ${courseVariations[i]} 생성 완료: ${route.route?.length || 0}개 포인트, ${route.actualDistance || targetDistance.toFixed(1)}km`);
      } catch (error) {
        console.error(`❌ 코스 ${i + 1} 생성 실패:`, error.message);
        console.error('Stack:', error.stack);
      }
    }

    if (courses.length === 0) {
      return res.status(500).json({
        success: false,
        error: '코스를 생성할 수 없습니다.'
      });
    }

    res.json({
      success: true,
      courses
    });
  } catch (error) {
    console.error('Error generating course:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/running/analyze-photo
 * 사진 분석 (OpenAI Vision)
 */
router.post('/analyze-photo', upload.single('photo'), async (req, res) => {
  try {
    console.log('📸 사진 분석 요청 수신');

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: '사진 파일이 필요합니다.'
      });
    }

    const { keywords } = req.body;

    console.log('요청 키워드:', keywords);

    // 1. 이미지 리사이즈 및 압축
    const processed = await photoService.processPhoto(req.file.buffer, {
      maxWidth: 1024,
      maxHeight: 1024,
      quality: 80
    });

    if (!processed.success) {
      return res.status(400).json({
        success: false,
        error: processed.error
      });
    }

    // 2. Base64 변환
    const base64Image = photoService.convertToBase64(processed.buffer);

    // 3. OpenAI Vision으로 이미지 분석
    const imageAnalysis = await openaiService.analyzeRunningPhoto(base64Image, keywords);

    // 4. Upstage Solar로 릴스 대본 생성
    const generatedContent = await upstageService.generateReelsScript(
      imageAnalysis.summary,
      imageAnalysis.details,
      keywords
    );

    res.json({
      success: true,
      data: {
        imageAnalysis,
        generatedContent
      }
    });
  } catch (error) {
    console.error('Error analyzing photo:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/running/ai-summary
 * 러닝 기록 요약 생성 (텍스트 기반)
 */
router.post('/ai-summary', async (req, res) => {
  try {
    const { date, location, distance, time, pace, keywords, memo } = req.body;

    console.log('📝 러닝 기록 요약 요청 수신');
    console.log('요청 데이터:', { date, location, distance, time, pace, keywords, memo });

    if (!date || !location || !distance || !time) {
      return res.status(400).json({
        success: false,
        error: '날짜, 위치, 거리, 시간은 필수입니다.'
      });
    }

    const summary = await upstageService.generateRunningSummary({
      date,
      location,
      distance,
      time,
      pace,
      keywords,
      memo
    });

    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    console.error('Error generating AI summary:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/oasis
 * 오아시스(관광지, 음식점) 추천
 */
router.get('/oasis', async (req, res) => {
  try {
    const { lat, lng, distance } = req.query;

    console.log('🏝️ 오아시스 요청:', { lat, lng, distance });

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        error: '위도와 경도는 필수입니다.'
      });
    }

    const distanceValue = parseFloat(distance) || 5.0;
    const markerLimits = calculateMarkerLimits(distanceValue);

    // 주변 관광지 / 음식점 검색 (Big-데이터웨이브 + 카카오 Local)
    const [touristSpots, restaurants] = await Promise.all([
      publicDataService.searchTouristSpots({ lat, lng, radiusKm: distanceValue, limit: markerLimits.touristSpots }),
      publicDataService.searchRestaurants({ lat, lng, radiusKm: distanceValue, limit: markerLimits.restaurants })
    ]);

    res.json({
      success: true,
      data: {
        markerLimits,
        touristSpots,
        restaurants
      }
    });
  } catch (error) {
    console.error('Error getting oasis:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/local-themes
 * 로컬 데이터 기반 테마 목록
 */
router.get('/local-themes', (req, res) => {
  try {
    const themes = localDataService.getRunningThemes();
    res.json({
      success: true,
      data: themes
    });
  } catch (error) {
    console.error('Error getting local themes:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/local-courses
 * 로컬 데이터 기반 코스 목록
 */
router.get('/local-courses', (req, res) => {
  try {
    const courses = localDataService.getRunningCourses();
    res.json({
      success: true,
      data: courses
    });
  } catch (error) {
    console.error('Error getting local courses:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/local-course/:id
 * 로컬 데이터 기반 코스 상세 정보
 */
router.get('/local-course/:id', (req, res) => {
  try {
    const courseId = parseInt(req.params.id, 10);
    const course = localDataService.getRunningCourseById(courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        error: '코스를 찾을 수 없습니다.'
      });
    }

    res.json({
      success: true,
      data: course
    });
  } catch (error) {
    console.error('Error getting local course:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/running/health
 * Health check
 */
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'RunWave API is running',
    timestamp: new Date().toISOString()
  });
});

export default router;

import { get, off, onValue, ref, update } from "firebase/database";
import { auth, rtdb } from "../firebase";

export const APPLICATION_STATUSES = ["Applied", "Pending", "Interview", "Rejected"];

function getVerifiedUid(expectedUid) {
  if (!rtdb || !auth) return null;
  const activeUid = auth.currentUser?.uid || null;
  if (!activeUid) return null;
  if (expectedUid && expectedUid !== activeUid) return null;
  return activeUid;
}

function cleanObject(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined)
  );
}

/**
 * Subscribe in real time to a private user subtree (users/{uid}/{subPath}).
 * Returns an unsubscribe function safe to call inside useEffect cleanup.
 */
export function subscribeToUserNode(uid, subPath, onData, onError) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid) {
    return () => {};
  }
  const nodePath = subPath ? `users/${verifiedUid}/${subPath}` : `users/${verifiedUid}`;
  const nodeRef = ref(rtdb, nodePath);
  const unsubscribe = onValue(
    nodeRef,
    (snapshot) => {
      onData(snapshot.exists() ? snapshot.val() : null);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
  return () => {
    unsubscribe();
    off(nodeRef);
  };
}

/**
 * Save or merge user identity under users/{uid}/profile on login without overwriting existing fields.
 */
export async function syncUserLoginProfile(fbUser, backendUser = null) {
  const uid = getVerifiedUid(fbUser?.uid);
  if (!uid) return false;

  const profileRef = ref(rtdb, `users/${uid}/profile`);
  let existing = {};
  try {
    const snap = await get(profileRef);
    if (snap.exists() && snap.val()) {
      existing = snap.val();
    }
  } catch {
    // non-fatal if read fails before merge update
  }

  const now = new Date().toISOString();
  const createdAt =
    existing.createdAt ||
    backendUser?.created_at ||
    fbUser?.metadata?.creationTime ||
    now;

  await update(
    profileRef,
    cleanObject({
      uid,
      name: fbUser?.displayName || backendUser?.full_name || existing.name || "",
      email: (fbUser?.email || backendUser?.email || existing.email || "").toLowerCase(),
      photoUrl: fbUser?.photoURL || backendUser?.photo_url || existing.photoUrl || "",
      createdAt,
      lastLoginAt: now,
      updatedAt: now,
    })
  );
  return true;
}

/**
 * Partially update profile fields under users/{uid}/profile without clobbering sibling keys.
 */
export async function updateUserProfileFields(uid, fields) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !fields) return false;

  const profileRef = ref(rtdb, `users/${verifiedUid}/profile`);
  await update(
    profileRef,
    cleanObject({
      ...fields,
      updatedAt: new Date().toISOString(),
    })
  );
  return true;
}

/**
 * Sync structured resume analysis results (never raw PDF binary files) under users/{uid}.
 */
export async function syncResumeAnalysis(uid, resumeData, targetRole = "") {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !resumeData) return false;

  const now = new Date().toISOString();
  const rootRef = ref(rtdb, `users/${verifiedUid}`);

  const profileUpdates = cleanObject({
    "profile/education":
      Array.isArray(resumeData.education) && resumeData.education.length > 0
        ? resumeData.education[0]
        : undefined,
    "profile/experience": Array.isArray(resumeData.experience)
      ? resumeData.experience
      : undefined,
    "profile/skills": Array.isArray(resumeData.skills)
      ? resumeData.skills.map((s) => s.skill_name || s)
      : undefined,
    "profile/targetRole": targetRole || undefined,
    "profile/updatedAt": now,
    "resumeAnalysis/filename": resumeData.filename || "Skill Profile",
    "resumeAnalysis/fileSizeBytes": resumeData.file_size_bytes || 0,
    "resumeAnalysis/candidateName": resumeData.candidate_name || "",
    "resumeAnalysis/summary": resumeData.summary || "",
    "resumeAnalysis/skills": resumeData.skills || [],
    "resumeAnalysis/categorizedSkills": resumeData.categorized_skills || {},
    "resumeAnalysis/education": resumeData.education || [],
    "resumeAnalysis/experience": resumeData.experience || [],
    "resumeAnalysis/projects": resumeData.projects || [],
    "resumeAnalysis/targetRole": targetRole || "",
    "resumeAnalysis/analyzedAt": now,
  });

  await update(rootRef, profileUpdates);
  return true;
}

/**
 * Sync updated candidate skills without overwriting other resume sections.
 */
export async function syncSkillsSnapshot(uid, skills, targetRole = "") {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid) return false;

  const now = new Date().toISOString();
  const rootRef = ref(rtdb, `users/${verifiedUid}`);
  await update(
    rootRef,
    cleanObject({
      "profile/skills": (skills || []).map((s) => s.skill_name || s),
      "profile/targetRole": targetRole || undefined,
      "profile/updatedAt": now,
      "resumeAnalysis/skills": skills || [],
      "resumeAnalysis/targetRole": targetRole || undefined,
      "resumeAnalysis/analyzedAt": now,
    })
  );
  return true;
}

/**
 * Save recommended jobs under users/{uid}/recommendations.
 */
export async function syncRecommendedJobs(uid, recommendations, targetRole = "") {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !Array.isArray(recommendations)) return false;

  const items = {};
  for (const rec of recommendations) {
    if (!rec?.job?.id) continue;
    items[String(rec.job.id)] = {
      jobId: rec.job.id,
      rank: rec.rank,
      title: rec.job.title,
      company: rec.job.company,
      location: rec.job.location,
      roleCategory: rec.job.role_category,
      matchScore: rec.final_match_score,
      skillMatchScore: rec.skill_coverage_score,
      matchingSkills: rec.matching_skills || [],
      missingSkills: rec.missing_skills || [],
    };
  }

  await update(ref(rtdb, `users/${verifiedUid}/recommendations`), {
    targetRole: targetRole || "",
    updatedAt: new Date().toISOString(),
    items,
  });
  return true;
}

/**
 * Toggle bookmark state for a job under users/{uid}/bookmarks/{jobId}.
 */
export async function toggleBookmarkedJob(uid, job, currentlyBookmarked) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !job?.id) return false;

  const bookmarksRef = ref(rtdb, `users/${verifiedUid}/bookmarks`);
  if (currentlyBookmarked) {
    await update(bookmarksRef, { [String(job.id)]: null });
  } else {
    await update(bookmarksRef, {
      [String(job.id)]: {
        jobId: job.id,
        title: job.title,
        company: job.company,
        location: job.location || "",
        roleCategory: job.role_category || "",
        bookmarkedAt: new Date().toISOString(),
      },
    });
  }
  return true;
}

/**
 * Track job application status (Applied, Pending, Interview, Rejected) under users/{uid}/jobStatuses/{jobId}.
 */
export async function setJobApplicationStatus(uid, job, newStatus) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !job?.id) return false;

  const statusesRef = ref(rtdb, `users/${verifiedUid}/jobStatuses`);
  if (!newStatus || !APPLICATION_STATUSES.includes(newStatus)) {
    await update(statusesRef, { [String(job.id)]: null });
    return true;
  }

  await update(statusesRef, {
    [String(job.id)]: {
      jobId: job.id,
      title: job.title,
      company: job.company,
      location: job.location || "",
      roleCategory: job.role_category || "",
      status: newStatus,
      updatedAt: new Date().toISOString(),
    },
  });
  return true;
}

/**
 * Sync missing skills analysis under users/{uid}/missingSkills.
 */
export async function syncMissingSkills(uid, gapData) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !gapData) return false;

  await update(ref(rtdb, `users/${verifiedUid}/missingSkills`), {
    targetRole: gapData.target_role || "",
    skillMatchPercentage: gapData.skill_match_percentage ?? 0,
    prioritySkills: gapData.priority_skills_to_learn || [],
    items: (gapData.missing_skills || []).map((item) => ({
      skillName: item.skill_name,
      demandCount: item.demand_count,
      priority: item.priority,
      targetRoles: item.target_roles || [],
    })),
    updatedAt: new Date().toISOString(),
  });
  return true;
}

function toRtdbKey(raw) {
  return String(raw || "item")
    .trim()
    .toLowerCase()
    .replace(/[.#$\[\]/]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 80) || "item";
}

/**
 * Sync personalized learning roadmap under users/{uid}/learningRoadmap.
 */
export async function syncLearningRoadmap(
  uid,
  roadmapItems,
  targetRole = "",
  timeframeMeta = {}
) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !Array.isArray(roadmapItems)) return false;

  const total = roadmapItems.length;
  const completedCount = roadmapItems.filter((m) => m.status === "completed").length;
  const overallProgress =
    timeframeMeta.overallProgress ??
    (total > 0 ? Math.round((completedCount / total) * 1000) / 10 : 0);
  const currentActiveSkill =
    timeframeMeta.currentActiveSkill ||
    roadmapItems.find((m) => m.status === "unlocked")?.skill_name ||
    roadmapItems[0]?.skill_name ||
    "";

  await update(ref(rtdb, `users/${verifiedUid}/learningRoadmap`), {
    targetRole: targetRole || "",
    targetYears: timeframeMeta.targetYears ?? 0,
    targetMonths: timeframeMeta.targetMonths ?? 0,
    timeframeLabel: timeframeMeta.timeframeLabel || "",
    totalSkills: total,
    completedCount,
    overallProgress,
    currentActiveSkill,
    items: roadmapItems.map((m, idx) => ({
      stepOrder: m.step_order ?? idx + 1,
      skillName: m.skill_name,
      status: m.status || (idx === 0 ? "unlocked" : "locked"),
      importance: m.importance,
      estimatedDuration: m.estimated_duration,
      textProgress: m.text_progress ?? 0,
      videoProgress: m.video_progress ?? 0,
      bestQuizScore: m.best_quiz_score ?? 0,
      quizAttempts: m.quiz_attempts ?? 0,
      learningSequence: m.learning_sequence || [],
      recommendedCourses: m.recommended_courses || [],
      practicalProjects: m.practical_projects || [],
    })),
    updatedAt: new Date().toISOString(),
  });
  return true;
}

/**
 * Sync strict sequential learning progression under users/{uid}/learning.
 */
export async function syncLearningProgression(uid, roadmapResponse) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !roadmapResponse) return false;

  const items = Array.isArray(roadmapResponse.roadmap) ? roadmapResponse.roadmap : [];
  const completedSkills = items
    .filter((m) => m.status === "completed")
    .map((m) => m.skill_name);
  const unlockedSkills = items
    .filter((m) => m.status === "unlocked")
    .map((m) => m.skill_name);
  const lockedSkills = items
    .filter((m) => m.status === "locked")
    .map((m) => m.skill_name);

  await update(
    ref(rtdb, `users/${verifiedUid}/learning`),
    cleanObject({
      targetRole: roadmapResponse.target_role || "",
      timeframeLabel: roadmapResponse.timeframe_label || "",
      overallProgress: roadmapResponse.overall_progress ?? 0,
      completedCount: roadmapResponse.completed_count ?? completedSkills.length,
      totalSkills: roadmapResponse.total_skills ?? items.length,
      currentActiveSkill:
        roadmapResponse.current_active_skill || unlockedSkills[0] || "",
      completedSkills,
      unlockedSkills,
      lockedSkills,
      skillSequence: items.map((m, idx) => ({
        stepOrder: m.step_order ?? idx + 1,
        skillName: m.skill_name,
        status: m.status || (idx === 0 ? "unlocked" : "locked"),
        estimatedDuration: m.estimated_duration || "",
        textProgress: m.text_progress ?? 0,
        videoProgress: m.video_progress ?? 0,
        bestQuizScore: m.best_quiz_score ?? 0,
        quizAttempts: m.quiz_attempts ?? 0,
      })),
      updatedAt: new Date().toISOString(),
    })
  );
  return true;
}

/**
 * Sync individual skill course text & video lesson progress under users/{uid}/learning/courses/{skillKey}.
 */
export async function syncCourseProgressSnapshot(uid, courseData) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !courseData?.skill_name) return false;

  const skillKey = toRtdbKey(courseData.skill_name);
  await update(
    ref(rtdb, `users/${verifiedUid}/learning/courses/${skillKey}`),
    cleanObject({
      skillName: courseData.skill_name,
      stepOrder: courseData.step_order ?? 1,
      status: courseData.status || "unlocked",
      textProgress: courseData.text_progress ?? 0,
      videoProgress: courseData.video_progress ?? 0,
      completedTopics: courseData.completed_topics || [],
      watchedVideos: courseData.watched_videos || [],
      bestQuizScore: courseData.best_quiz_score ?? 0,
      quizAttempts: courseData.quiz_attempts ?? 0,
      updatedAt: new Date().toISOString(),
    })
  );
  return true;
}

/**
 * Record authoritative backend-verified quiz attempt result under users/{uid}/learning/quizAttempts.
 */
export async function recordQuizAttemptRealtime(uid, submitResp) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !submitResp?.quiz_id) return false;

  const attemptKey = `quiz_${submitResp.quiz_id}`;
  await update(
    ref(rtdb, `users/${verifiedUid}/learning/quizAttempts/${attemptKey}`),
    cleanObject({
      quizId: submitResp.quiz_id,
      skillName: submitResp.skill_name,
      scorePercentage: submitResp.score_percentage,
      passed: Boolean(submitResp.passed),
      correctCount: submitResp.correct_count,
      totalQuestions: submitResp.total_questions,
      courseCompleted: Boolean(submitResp.course_completed),
      nextUnlockedSkill: submitResp.next_unlocked_skill || null,
      overallProgress: submitResp.overall_progress ?? 0,
      submittedAt: new Date().toISOString(),
    })
  );
  return true;
}

/**
 * Sync ATS compatibility score under users/{uid}/atsScore.
 */
export async function syncAtsScore(uid, atsData) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !atsData) return false;

  await update(
    ref(rtdb, `users/${verifiedUid}/atsScore`),
    cleanObject({
      atsScore: atsData.ats_score ?? 0,
      ratingLabel: atsData.rating_label || "",
      targetRole: atsData.target_role || "",
      matchedKeywords: atsData.matched_keywords || [],
      missingKeywords: atsData.missing_keywords || [],
      updatedAt: new Date().toISOString(),
    })
  );
  return true;
}

/**
 * Sync interview preparation pack and answer practice scores under users/{uid}/interviewPrep.
 */
export async function syncInterviewPrepSnapshot(uid, prepData, practiceScores = {}) {
  const verifiedUid = getVerifiedUid(uid);
  if (!verifiedUid || !prepData) return false;

  await update(
    ref(rtdb, `users/${verifiedUid}/interviewPrep`),
    cleanObject({
      targetRole: prepData.target_role || "",
      difficulty: prepData.difficulty || "Intermediate",
      focusTopic: prepData.focus_topic || "",
      technicalCount: (prepData.technical_questions || []).length,
      behavioralCount: (prepData.behavioral_questions || []).length,
      scenarioCount: (prepData.scenario_questions || []).length,
      practiceScores,
      updatedAt: new Date().toISOString(),
    })
  );
  return true;
}

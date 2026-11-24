// 【人物建模 v6.1】程序化行走驱动（修复交替前后摆臂 + 修复 SetSwing 父空间旋转）
//
// 修复内容：
// 1. 修复 SetSwing 使用 bone.InverseTransformDirection 导致的逐帧轴向漂移：
//    改为换算到 bone.parent 空间后左乘初始旋转 rest。
// 2. 修复手臂「张开且同前同后」问题：
//    - 搭配新版自然垂臂 FBX（armsDownRestPose = true）：手臂与腿统一绕 transform.right
//      前后摆动，左右取反实现自然的「左手配右脚」交替摆臂。
//    - 若仍测试旧版宽张开 A-Pose FBX（armsDownRestPose = false）：自动绕 Vector3.up
//      并以左右同号旋转，保证依然是交替前后摆臂而不是一起前一起后。

using UnityEngine;

namespace ChibiV61
{
    public class VillagerWalkDriverV61 : MonoBehaviour
    {
        [Header("行走参数（2026-11-24 步幅精确联动版：幅度减 30%，位移=步幅几何）")]
        public float walkSpeed = 1f;            // 速度倍率（1 = 几何精确速度，避免滑步）
        public float phase = 0f;                // 相位偏移 0..1（错开步态）
        public float ampThigh = 21f;            // 大腿摆幅（度）—— 原 28 减 30%
        public float ampShin = 29f;             // 膝盖弯曲 —— 原 38 减 30%
        public float ampArm = 18f;              // 手臂摆幅 —— 原 26 减 30%
        public float ampForearm = 10f;          // 手肘固定弯 —— 原 14 减 30%
        public float ampFoot = 10f;             // 脚面补偿 —— 原 12 减 30%
        public float ampBob = 0.015f;           // 骨盆起伏（米）—— 原 0.022 减 30%
        public float spineLean = 2f;            // 躯干轻微前倾
        public float globalSign = 1f;           // 若迈步方向整体相反改成 -1

        [Header("步幅精确联动（位移 = 步幅几何，脚不滑地）")]
        public float legLength = 0.44f;         // 髋(0.44)到脚底(0)，实测
        public float cycleTime = 1.0f;          // 一个行走周期时长（秒），与 Blender CYCLE_FRAMES/FPS 一致
                                                // 周期位移 stride = 4·L·sin(θ)（左右各一步）
                                                // 速度 = stride / cycleTime ≈ 0.630 m/s

        [Header("骨架姿态适配")]
        [Tooltip("新版自然垂臂 FBX 勾选 true；旧版 40° 张开 A-Pose FBX 勾选 false")]
        public bool armsDownRestPose = true;

        [Header("贴合地面")]
        public float groundY = 0f;

        Transform thighL, thighR, shinL, shinR, armL, armR,
                  forearmL, forearmR, footL, footR, pelvis, spine;
        Quaternion thighL0, thighR0, shinL0, shinR0,
                   armL0, armR0, forearmL0, forearmR0, footL0, footR0, spine0;
        Vector3 pelvis0;
        bool bound;
        float t;

        void Awake() { FindBones(); }

        void FindBones()
        {
            Transform[] all = GetComponentsInChildren<Transform>(true);
            thighL = Find(all, "Thigh.L"); thighR = Find(all, "Thigh.R");
            shinL = Find(all, "Shin.L"); shinR = Find(all, "Shin.R");
            armL = Find(all, "UpperArm.L"); armR = Find(all, "UpperArm.R");
            forearmL = Find(all, "Forearm.L"); forearmR = Find(all, "Forearm.R");
            footL = Find(all, "Foot.L"); footR = Find(all, "Foot.R");
            spine = Find(all, "Spine");
            pelvis = Find(all, "Pelvis");

            if (thighL == null || thighR == null)
            {
                Debug.LogWarning("[V61] 没找到 Thigh.L/R，确认挂在村民 FBX 根上");
                return;
            }
            thighL0 = thighL.localRotation; thighR0 = thighR.localRotation;
            shinL0 = shinL ? shinL.localRotation : Quaternion.identity;
            shinR0 = shinR ? shinR.localRotation : Quaternion.identity;
            armL0 = armL ? armL.localRotation : Quaternion.identity;
            armR0 = armR ? armR.localRotation : Quaternion.identity;
            forearmL0 = forearmL ? forearmL.localRotation : Quaternion.identity;
            forearmR0 = forearmR ? forearmR.localRotation : Quaternion.identity;
            footL0 = footL ? footL.localRotation : Quaternion.identity;
            footR0 = footR ? footR.localRotation : Quaternion.identity;
            spine0 = spine ? spine.localRotation : Quaternion.identity;
            pelvis0 = pelvis ? pelvis.localPosition : Vector3.zero;
            bound = true;
        }

        static Transform Find(Transform[] all, string name)
        {
            foreach (var tr in all)
            {
                if (tr.name == name) return tr;
            }
            return null;
        }

        void Update()
        {
            if (!bound) { FindBones(); if (!bound) return; }

            // t 与位移由同一几何公式驱动：周期内前进 stridePerCycle，脚不滑地
            float stridePerCycle = 4f * legLength * Mathf.Sin(ampThigh * Mathf.Deg2Rad);
            t = (t + Time.deltaTime * walkSpeed / cycleTime) % 1f;
            float a = ((t + phase) % 1f) * 2f * Mathf.PI;
            float sw = Mathf.Sin(a);
            float s = globalSign;

            // 角色右侧水平轴：绕它旋转 = 标准前后迈步 / 前后摆臂 / 躯干前倾
            Vector3 sideAxis = transform.right;

            // 1. 双腿交替前后迈步 + 膝盖自然微弯 + 脚踝补偿
            SetSwing(thighL, thighL0, sideAxis,  ampThigh * sw * s);
            SetSwing(thighR, thighR0, sideAxis, -ampThigh * sw * s);
            SetSwing(shinL, shinL0, sideAxis, ampShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f)) * s);
            SetSwing(shinR, shinR0, sideAxis, ampShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f + Mathf.PI)) * s);
            SetSwing(footL, footL0, sideAxis, -ampFoot * sw * s);
            SetSwing(footR, footR0, sideAxis,  ampFoot * sw * s);

            // 2. 双臂自然交替前后摆动（与同侧大腿反相：左腿迈前时右臂摆前）
            if (armsDownRestPose)
            {
                // 新版自然垂臂 FBX：直接绕角色左右轴前后摆臂，贴近身体两侧
                SetSwing(armL, armL0, sideAxis, -ampArm * sw * s);
                SetSwing(armR, armR0, sideAxis,  ampArm * sw * s);
                // 肘部自然朝前微弯
                SetSwing(forearmL, forearmL0, sideAxis, -ampForearm * s);
                SetSwing(forearmR, forearmR0, sideAxis, -ampForearm * s);
            }
            else
            {
                // 兼容旧版宽张开 A-Pose FBX：绕竖直轴必须左右同号才是交替前后摆！
                Vector3 upAxis = transform.up;
                SetSwing(armL, armL0, upAxis, ampArm * sw * s);
                SetSwing(armR, armR0, upAxis, ampArm * sw * s);
                SetSwing(forearmL, forearmL0, upAxis, -ampForearm * s);
                SetSwing(forearmR, forearmR0, upAxis,  ampForearm * s);
            }

            // 3. 躯干微前倾 + 骨盆随迈步轻弹
            SetSwing(spine, spine0, sideAxis, -spineLean * s);
            if (pelvis)
            {
                pelvis.localPosition = pelvis0 + Vector3.up * (ampBob * Mathf.Abs(sw));
            }

            // 4. 前进：位移与步幅严格同步 —— 每周期恰好前进 stridePerCycle，脚不滑地
            Vector3 pos = transform.position;
            pos += transform.forward * (stridePerCycle * walkSpeed / cycleTime * Time.deltaTime);
            pos.y = groundY;
            transform.position = pos;
        }

        /// <summary>
        /// 将世界空间的摆动轴换算到父骨骼空间再左乘初始姿态 rest，
        /// 彻底避免读取当前帧已旋转的 bone 自身坐标导致轴向漂移。
        /// </summary>
        static void SetSwing(Transform bone, Quaternion rest, Vector3 axisWorld, float deg)
        {
            if (!bone || !bone.parent) return;
            Vector3 axisInParent = bone.parent.InverseTransformDirection(axisWorld.normalized);
            bone.localRotation = Quaternion.AngleAxis(deg, axisInParent) * rest;
        }
    }
}